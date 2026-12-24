import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliFlag(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === `--${name}` && args[i + 1] && !args[i + 1].startsWith('--')) {
      return args[i + 1];
    }
    if (arg.startsWith(`--${name}=`)) {
      return arg.slice(name.length + 3);
    }
  }
  return undefined;
}

const PORT = Number(readCliFlag('port')) || Number(process.env.PORT) || 3000;
const HOST = readCliFlag('host') || '0.0.0.0';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const MAX_BASE64_LENGTH = 10 * 1024 * 1024; // ~7.5MB raw image max

interface ScannedMemoItem {
  serial: number;
  productName: string;
  brand: string;
  sku: string;
  qty: number;
  unit: string;
  unitCostBdt: number;
  wholesalePrice: number;
  retailPrice: number;
  qualityGrade: string;
  partType: string;
  lineTotalBdt: number;
}

interface ScannedMemoResponse {
  supplierName: string;
  invoiceNo: string;
  invoiceDate: string;
  subtotal: number;
  discount: number;
  paidAmount: number;
  notes: string;
  items: ScannedMemoItem[];
}

function getFirebaseWebApiKey(): string {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return '';
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
  } catch {
    return '';
  }
}

async function verifyFirebaseBearerToken(req: Request): Promise<{ ok: boolean; status?: number; message?: string }> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, message: 'Authentication required. Please sign in first.' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, message: 'Invalid authentication token.' };
  }

  const firebaseApiKey = getFirebaseWebApiKey();
  if (!firebaseApiKey) {
    return {
      ok: false,
      status: 503,
      message: 'Authentication service is temporarily unavailable. Please try again later.',
    };
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyRes.ok) {
      return { ok: false, status: 401, message: 'Session expired or unauthorized. Please sign in again.' };
    }
    const data = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; emailVerified?: boolean }>;
    };
    if (!Array.isArray(data.users) || !data.users[0]?.localId) {
      return { ok: false, status: 401, message: 'Unable to verify user session.' };
    }
    if (data.users[0].emailVerified !== true) {
      return { ok: false, status: 403, message: 'Please verify your email address before using this feature.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 503, message: 'Could not verify user session right now. Please try again.' };
  }
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanNum(val: unknown, min = 0, max = 100000000): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function normalizeMimeType(raw: unknown): string {
  const m = String(raw || '').trim().toLowerCase();
  if (m === 'image/jpg') return 'image/jpeg';
  return m;
}

const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const MEMO_JSON_SCHEMA = {
  type: 'object',
  properties: {
    supplierName: { type: 'string', description: 'Shop/supplier/company name on top of the purchase memo, or empty string if unclear.' },
    invoiceNo: { type: 'string', description: 'Memo / invoice / voucher / bill number if present, else empty string.' },
    invoiceDate: { type: 'string', description: 'Date printed/written on memo in YYYY-MM-DD format if present, else empty string.' },
    subtotal: { type: 'number', description: 'Subtotal or total bill before discount in the memo currency.' },
    discount: { type: 'number', description: 'Discount/less amount in the memo currency, or 0.' },
    paidAmount: { type: 'number', description: 'Paid / cash deposit / advance amount in the memo currency if shown, else 0.' },
    notes: { type: 'string', description: 'Short note about unclear rows or extra charges like transport/courier/GST/VAT if visible.' },
    items: {
      type: 'array',
      description: 'Every individual purchased product row from the memo in exact top-to-bottom serial order.',
      items: {
        type: 'object',
        properties: {
          serial: { type: 'integer', description: '1-based serial number in memo order.' },
          productName: { type: 'string', description: 'Full product/model/item name cleanly written (English preferred if bilingual, else preserve original Bengali/Hindi/Urdu script).' },
          brand: { type: 'string', description: 'Brand name if identifiable (e.g. Samsung, Apple, Xiaomi, Vivo, Oppo, Realme, Generic).' },
          sku: { type: 'string', description: 'SKU / code / barcode / item code / HSN if printed on memo, else empty string.' },
          qty: { type: 'number', description: 'Purchased quantity (convert Bengali ০-৯, Devanagari ०-९, and Urdu/Persian ۰-۹ numerals to 0-9). Default 1 if omitted.' },
          unit: { type: 'string', description: 'Unit such as pcs, box, dz, kg, ltr, pack, set. Default pcs.' },
          unitCostBdt: { type: 'number', description: 'Unit purchase rate/price per single unit in the memo currency. If only line total and qty are written, compute lineTotal / qty.' },
          lineTotalBdt: { type: 'number', description: 'Line total amount in the memo currency (qty * unitCostBdt).' },
          qualityGrade: { type: 'string', description: 'Quality/grade/variant if written (e.g. Original, OLED, Incell, Standard), else Standard.' },
          partType: { type: 'string', description: 'Short category/type if obvious (e.g. Display, Battery, Charger, Medicine, Grocery, General), else General.' },
        },
        required: ['serial', 'productName', 'qty', 'unitCostBdt', 'lineTotalBdt'],
      },
    },
  },
  required: ['supplierName', 'invoiceNo', 'invoiceDate', 'subtotal', 'discount', 'paidAmount', 'items'],
};

const app = express();
app.disable('x-powered-by');

app.post(
  '/api/scan-purchase-memo',
  express.json({ limit: '12mb' }),
  async (req: Request, res: Response) => {
    try {
      const authCheck = await verifyFirebaseBearerToken(req);
      if (!authCheck.ok) {
        res.status(authCheck.status || 401).json({ error: authCheck.message || 'Unauthorized' });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY;
      const client =
        aiClient ||
        (apiKey
          ? new GoogleGenAI({
              apiKey,
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
            })
          : null);

      if (!client) {
        console.error('[scan-purchase-memo] Missing GEMINI_API_KEY configuration on server.');
        res.status(503).json({
          error: 'Memo scanner service is temporarily unavailable. Please try again shortly.',
        });
        return;
      }

      const body = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        businessCategory?: unknown;
      };

      const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s+/g, '');
      const mimeType = normalizeMimeType(body.mimeType);
      const businessCategory = cleanText(body.businessCategory, 80) || 'Wholesale / Retail Business';

      if (!cleanBase64 || cleanBase64.length < 100) {
        res.status(400).json({ error: 'No valid memo image received. Please capture or upload a clear photo.' });
        return;
      }
      if (cleanBase64.length > MAX_BASE64_LENGTH) {
        res.status(413).json({ error: 'Image is too large. Please capture a smaller or clearer photo.' });
        return;
      }
      if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported image format. Please use JPEG, PNG, WebP, or HEIC.' });
        return;
      }

      const prompt = [
        `Read this purchase memo / supplier invoice photo carefully for a South Asian / international "${businessCategory}" shop.`,
        'Extract EVERY purchased product line item in exact top-to-bottom serial order.',
        'Convert any Bengali (০-৯), Hindi/Devanagari (०-९), or Urdu/Arabic-Indic (۰-۹ / ٠-٩) numerals into standard ASCII digits (0-9).',
        'Do NOT include summary lines like "Total", "মোট", "সর্বমোট", "कुल", "जमा", "बकाया", "کل", "بقایا", "Discount", "বাদ", "Paid", "Due", "Previous Due", or GST/VAT summary rows inside the items array.',
        'If a handwritten row has qty and total amount but no unit rate, compute unitCostBdt = lineTotalBdt / qty.',
        'If a row has qty and unit rate but no total, compute lineTotalBdt = qty * unitCostBdt.',
        'Keep supplier name, memo number, date, discount, and paid amount accurately.',
      ].join(' ');

      const interaction = await client.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are an accurate OCR parser for wholesale/retail purchase memos, handwritten cash memos, and printed supplier invoices in Bengali, English, Hindi, and Urdu (Bangladesh, India, Pakistan, and international). Output strictly valid JSON matching the schema.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MEMO_JSON_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(502).json({ error: 'Could not read any data from this photo. Try taking a clearer, well-lit photo.' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        parsed = JSON.parse(cleaned) as Record<string, unknown>;
      }

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const items: ScannedMemoItem[] = rawItems
        .slice(0, 200)
        .map((row, idx): ScannedMemoItem | null => {
          if (!row || typeof row !== 'object') return null;
          const r = row as Record<string, unknown>;
          const productName = cleanText(r.productName, 140);
          if (!productName) return null;
          const qty = Math.max(1, Math.round(cleanNum(r.qty, 1, 100000)));
          let unitCostBdt = cleanNum(r.unitCostBdt, 0, 100000000);
          let lineTotalBdt = cleanNum(r.lineTotalBdt, 0, 100000000);
          if (unitCostBdt <= 0 && lineTotalBdt > 0 && qty > 0) {
            unitCostBdt = Math.round((lineTotalBdt / qty) * 100) / 100;
          }
          if (lineTotalBdt <= 0 && unitCostBdt > 0) {
            lineTotalBdt = Math.round(qty * unitCostBdt * 100) / 100;
          }
          const brand = cleanText(r.brand, 60) || 'Generic';
          const sku = cleanText(r.sku, 64);
          const unit = cleanText(r.unit, 24) || 'pcs';
          const qualityGrade = cleanText(r.qualityGrade, 60) || 'Standard';
          const partType = cleanText(r.partType, 60) || 'General';
          const roundedCost = Math.round(unitCostBdt);
          return {
            serial: Math.max(1, Math.round(cleanNum(r.serial, idx + 1, 999))),
            productName,
            brand,
            sku,
            qty,
            unit,
            unitCostBdt: roundedCost,
            wholesalePrice: Math.round(roundedCost * 1.15),
            retailPrice: Math.round(roundedCost * 1.3),
            qualityGrade,
            partType,
            lineTotalBdt: Math.round(lineTotalBdt),
          };
        })
        .filter((x): x is ScannedMemoItem => x !== null);

      const computedSubtotal = items.reduce((sum, it) => sum + it.qty * it.unitCostBdt, 0);
      const parsedSubtotal = cleanNum(parsed.subtotal, 0);
      const responsePayload: ScannedMemoResponse = {
        supplierName: cleanText(parsed.supplierName, 120),
        invoiceNo: cleanText(parsed.invoiceNo, 40),
        invoiceDate: cleanText(parsed.invoiceDate, 20),
        subtotal: Math.round(parsedSubtotal > 0 ? parsedSubtotal : computedSubtotal),
        discount: Math.round(cleanNum(parsed.discount, 0)),
        paidAmount: Math.round(cleanNum(parsed.paidAmount, 0)),
        notes: cleanText(parsed.notes, 300),
        items,
      };

      res.status(200).json(responsePayload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Memo scan failed on server.';
      console.error('[scan-purchase-memo] error:', msg);
      res.status(502).json({
        error: 'Failed to read the memo photo right now. Please try again with a clearer, well-lit image.',
      });
    }
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-hmr-client-ws',
          enforce: 'post',
          transform(code, id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (
              normalizedId.includes('vite/dist/client/client.mjs') ||
              normalizedId.includes('vite/dist/client/bundledDevClient.mjs')
            ) {
              const patched = code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in middleware mode */'
                )
                .replace(
                  'setupForwardConsoleHandler(transport, forwardConsole);',
                  '/* Console forwarding disabled in middleware mode */'
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                );
              if (patched !== code) {
                return { code: patched, map: null };
              }
            }
            return null;
          },
        },
      ],
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`HishabDesk server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
