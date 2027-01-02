import {
  Camera,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  PackagePlus,
  Plus,
  RefreshCw,
  ScanLine,
  Trash2,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { auth } from '../firebase';
import { applyMemoScanStockIn, saveSupplier } from '../services/erpService';
import { makeL } from '../i18n';
import type { LangCode, LedgerPaymentMethod, Product, Supplier } from '../types';
import { exportCsvFile, formatBdt, getActiveCurrencySymbol } from '../utils/format';
import { useBackHandler } from '../hooks/useMobileBack';
import { formatUserError } from '../utils/friendlyError';
import { scanPurchaseMemoInBrowser } from '../utils/clientMemoOcr';

interface PurchaseMemoScannerModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  businessCategory?: string;
  products: Product[];
  suppliers?: Supplier[];
  onRefresh: () => Promise<void>;
}

interface EditableMemoRow {
  localId: string;
  serial: number;
  matchedProductId: string; // '' = create new SKU
  sku: string;
  brand: string;
  modelName: string;
  partType: string;
  qualityGrade: string;
  unit: string;
  qty: number;
  unitCostBdt: number;
  wholesalePrice: number;
  retailPrice: number;
}

interface ScanApiResult {
  supplierName?: string;
  invoiceNo?: string;
  invoiceDate?: string;
  subtotal?: number;
  discount?: number;
  paidAmount?: number;
  notes?: string;
  items?: Array<{
    serial?: number;
    productName?: string;
    brand?: string;
    sku?: string;
    qty?: number;
    unit?: string;
    unitCostBdt?: number;
    wholesalePrice?: number;
    retailPrice?: number;
    qualityGrade?: string;
    partType?: string;
    lineTotalBdt?: number;
  }>;
  error?: string;
}

function normalizeMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff\u0900-\u097f\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMatchingProduct(
  sku: string,
  brand: string,
  modelName: string,
  products: Product[]
): Product | undefined {
  const cleanSku = sku.trim().toLowerCase();
  if (cleanSku.length >= 2) {
    const bySkuOrBarcode = products.find(
      (p) =>
        p.sku.trim().toLowerCase() === cleanSku ||
        (p.barcode || '').trim().toLowerCase() === cleanSku
    );
    if (bySkuOrBarcode) return bySkuOrBarcode;
  }

  const targetFull = normalizeMatchText(`${brand} ${modelName}`);
  const targetName = normalizeMatchText(modelName);
  if (!targetName || targetName.length < 3) return undefined;

  for (const p of products) {
    const prodFull = normalizeMatchText(`${p.brand} ${p.modelName}`);
    const prodName = normalizeMatchText(p.modelName);
    if (prodFull === targetFull || prodName === targetName) return p;
  }

  // Fallback token overlap match for slight OCR variations
  const targetTokens = new Set(targetName.split(' ').filter((t) => t.length >= 2));
  if (targetTokens.size >= 2) {
    let bestProd: Product | undefined;
    let bestScore = 0;
    for (const p of products) {
      const prodTokens = new Set(normalizeMatchText(p.modelName).split(' ').filter((t) => t.length >= 2));
      if (prodTokens.size < 2) continue;
      let shared = 0;
      for (const tk of targetTokens) {
        if (prodTokens.has(tk)) shared += 1;
      }
      const ratio = shared / Math.max(targetTokens.size, prodTokens.size);
      if (ratio >= 0.78 && ratio > bestScore) {
        bestScore = ratio;
        bestProd = p;
      }
    }
    return bestProd;
  }

  return undefined;
}

async function compressImageToJpegBase64(
  source: File | Blob,
  maxDimension = 1600
): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const scale = maxDimension / Math.max(width, height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
        URL.revokeObjectURL(url);
        resolve({ base64, mimeType: 'image/jpeg', dataUrl });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = url;
  });
}

function makeRowId(): string {
  return `row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function PurchaseMemoScannerModal({
  open,
  onClose,
  lang,
  orgId,
  uid,
  userName,
  businessCategory,
  products,
  suppliers = [],
  onRefresh,
}: PurchaseMemoScannerModalProps) {
  const L = makeL(lang);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [step, setStep] = useState<'capture' | 'review' | 'done'>('capture');
  const [liveCameraOn, setLiveCameraOn] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [imagePayload, setImagePayload] = useState<{ base64: string; mimeType: string } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanStatusText, setScanStatusText] = useState('');
  const [usedBrowserOcr, setUsedBrowserOcr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Extracted memo metadata
  const [supplierName, setSupplierName] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [discount, setDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<EditableMemoRow[]>([]);

  // Margin & purchase-bill linking options
  const [wholesaleMarginPct, setWholesaleMarginPct] = useState(15);
  const [retailMarginPct, setRetailMarginPct] = useState(30);
  const [recordPurchaseBill, setRecordPurchaseBill] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [createSupplierIfNew, setCreateSupplierIfNew] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<LedgerPaymentMethod>('Cash');
  const [updateExistingSalePrices, setUpdateExistingSalePrices] = useState(false);
  const [doneSummary, setDoneSummary] = useState<{
    createdCount: number;
    updatedCount: number;
    totalUnitsAdded: number;
    purchaseId?: string;
  } | null>(null);

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setLiveCameraOn(false);
  };

  useBackHandler(open, onClose);

  useEffect(() => {
    if (!open) {
      stopLiveCamera();
    }
    return () => stopLiveCamera();
  }, [open]);

  const resetAll = () => {
    stopLiveCamera();
    setStep('capture');
    setPreviewDataUrl('');
    setImagePayload(null);
    setScanStatusText('');
    setUsedBrowserOcr(false);
    setErrorMsg('');
    setSupplierName('');
    setInvoiceNo('');
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setDiscount(0);
    setPaidAmount(0);
    setNotes('');
    setRows([]);
    setSelectedSupplierId('');
    setRecordPurchaseBill(suppliers.length > 0);
    setDoneSummary(null);
  };

  const handleClose = () => {
    stopLiveCamera();
    onClose();
  };

  const startLiveCamera = async () => {
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setLiveCameraOn(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setErrorMsg(
        L(
          'লাইভ ক্যামেরা চালু হয়নি। নিচের “ফোনের ক্যামেরা” বাটনে ট্যাপ করে সরাসরি ছবি তুলুন।',
          'Could not access live camera. Use "Take Memo Photo" to open your device camera.',
          'लाइव कैमरा नहीं खुल सका। नीचे "कैमरा से फ़ोटो लें" बटन दबाएं।',
          'لائیو کیمرہ نہیں کھل سکا۔ نیچے "کیمرہ سے تصویر لیں" بٹن دبائیں۔'
        )
      );
    }
  };

  const captureFromLiveVideo = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopLiveCamera();
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        try {
          const compressed = await compressImageToJpegBase64(blob);
          setPreviewDataUrl(compressed.dataUrl);
          setImagePayload({ base64: compressed.base64, mimeType: compressed.mimeType });
          setErrorMsg('');
        } catch (err) {
          setErrorMsg(
            formatUserError(
              err,
              lang,
              L('ছবি প্রসেস করা যায়নি।', 'Failed to process photo.', 'फ़ोटो प्रोसेस नहीं हो सकी।', 'تصویر پروسیس نہیں ہو سکی۔')
            )
          );
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    stopLiveCamera();
    try {
      const compressed = await compressImageToJpegBase64(file);
      setPreviewDataUrl(compressed.dataUrl);
      setImagePayload({ base64: compressed.base64, mimeType: compressed.mimeType });
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('ছবি পড়া যায়নি।', 'Could not read image.', 'छवि पढ़ी नहीं जा सकी।', 'تصویر پڑھی نہیں جا سکی۔')
        )
      );
    }
  };

  const handleRunOcrScan = async () => {
    if (!imagePayload) {
      setErrorMsg(
        L(
          'আগে মেমোর একটি স্পষ্ট ছবি তুলুন বা আপলোড করুন।',
          'Please capture or upload a memo photo first.',
          'कृपया पहले मेमो की एक स्पष्ट फ़ोटो लें या अपलोड करें।',
          'براہ کرم پہلے میمو کی واضح تصویر لیں یا اپ لوڈ کریں۔'
        )
      );
      return;
    }
    setScanning(true);
    setUsedBrowserOcr(false);
    setScanStatusText('');
    setErrorMsg('');
    try {
      let data: ScanApiResult | null = null;
      let ranClientOcr = false;

      const token = (await auth.currentUser?.getIdToken()) || '';
      const res = await fetch('/api/scan-purchase-memo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          imageBase64: imagePayload.base64,
          mimeType: imagePayload.mimeType,
          businessCategory: businessCategory || 'Wholesale & Retail',
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      if (!isJson) {
        if (res.status === 404 || res.status === 405) {
          ranClientOcr = true;
          const imgSource = previewDataUrl || `data:${imagePayload.mimeType};base64,${imagePayload.base64}`;
          setScanStatusText(
            L(
              'ব্রাউজারে মেমো OCR চালু হচ্ছে...',
              'Starting browser OCR...',
              'ब्राउज़र OCR शुरू हो रहा है...',
              'براؤزر OCR شروع ہو رہا ہے...'
            )
          );
          const localResult = await scanPurchaseMemoInBrowser(imgSource, lang, (pct) => {
            setScanStatusText(
              L(
                `ব্রাউজারে মেমো পড়া হচ্ছে... ${pct}%`,
                `Reading in browser... ${pct}%`,
                `ब्राउज़र में मेमो पढ़ा जा रहा है... ${pct}%`,
                `براؤزر میں میمو پڑھا جا رہا ہے... ${pct}%`
              )
            );
          });
          data = localResult;
        } else {
          throw new Error(
            L(
              `মেমো স্ক্যান সার্ভার থেকে সঠিক রেসপন্স আসেনি (HTTP ${res.status})। কিছুক্ষণ পর আবার চেষ্টা করুন।`,
              `Memo scan server returned an unexpected response (HTTP ${res.status}). Please try again.`,
              `मेमो स्कैन सर्वर से सही उत्तर नहीं मिला (HTTP ${res.status})। कृपया बाद में पुनः प्रयास करें।`,
              `میمو اسکین سرور سے درست جواب نہیں ملا (HTTP ${res.status})۔ براہ کرم بعد میں دوبارہ کوشش کریں۔`
            )
          );
        }
      } else {
        data = (await res.json()) as ScanApiResult;
        if (!res.ok) {
          throw new Error(data.error || 'OCR scan failed.');
        }
      }

      if (ranClientOcr) {
        setUsedBrowserOcr(true);
      }

      const rawItems = Array.isArray(data.items) ? data.items : [];
      if (rawItems.length === 0) {
        throw new Error(
          L(
            'এই ছবিতে কোনো পণ্যের তালিকা পাওয়া যায়নি। আরও স্পষ্ট ও আলোতে ছবি তুলে চেষ্টা করুন।',
            'No product rows were detected in this photo. Try taking a clearer, well-lit photo.',
            'इस फ़ोटो में कोई उत्पाद नहीं मिला। साफ़ और अच्छी रोशनी में फ़ोटो लें।',
            'اس تصویر میں کوئی پروڈکٹ نہیں ملا۔ واضح اور اچھی روشنی میں تصویر لیں۔'
          )
        );
      }

      const scannedSupName = (data.supplierName || '').trim();
      setSupplierName(scannedSupName);
      setInvoiceNo((data.invoiceNo || '').trim() || `MEMO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`);
      if (data.invoiceDate) setInvoiceDate(data.invoiceDate);
      setDiscount(Math.max(0, Math.round(Number(data.discount) || 0)));
      setPaidAmount(Math.max(0, Math.round(Number(data.paidAmount) || 0)));
      setNotes((data.notes || '').trim());

      if (scannedSupName && suppliers.length > 0) {
        const lower = scannedSupName.toLowerCase();
        const foundSup = suppliers.find(
          (s) => s.name.toLowerCase().includes(lower) || lower.includes(s.name.toLowerCase())
        );
        setSelectedSupplierId(foundSup?.id || '');
      }

      const mappedRows: EditableMemoRow[] = rawItems.map((it, idx) => {
        const brand = (it.brand || 'Generic').trim();
        const modelName = (it.productName || '').trim();
        const sku = (it.sku || '').trim();
        const matched = findMatchingProduct(sku, brand, modelName, products);
        const unitCost = Math.max(0, Math.round(Number(it.unitCostBdt) || 0));
        return {
          localId: makeRowId(),
          serial: idx + 1,
          matchedProductId: matched?.id || '',
          sku: matched ? matched.sku : sku,
          brand: matched ? matched.brand : brand,
          modelName: matched ? matched.modelName : modelName,
          partType: matched ? matched.partType : (it.partType || 'General').trim(),
          qualityGrade: matched ? matched.qualityGrade : (it.qualityGrade || 'Standard').trim(),
          unit: matched?.baseUnit || (it.unit || 'pcs').trim(),
          qty: Math.max(1, Math.round(Number(it.qty) || 1)),
          unitCostBdt: unitCost,
          wholesalePrice: matched
            ? matched.wholesalePrice
            : Math.round(unitCost * (1 + wholesaleMarginPct / 100)),
          retailPrice: matched
            ? matched.retailPrice
            : Math.round(unitCost * (1 + retailMarginPct / 100)),
        };
      });

      setRows(mappedRows);
      setStep('review');
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L(
            'মেমো স্ক্যান করতে সমস্যা হয়েছে।',
            'Failed to scan memo photo.',
            'मेमो स्कैन करने में त्रुटि हुई।',
            'میمو اسکین کرنے میں مسئلہ پیش آیا۔'
          )
        )
      );
    } finally {
      setScanning(false);
      setScanStatusText('');
    }
  };

  const applyMarginToAllNew = () => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        wholesalePrice: Math.round(r.unitCostBdt * (1 + Math.max(0, wholesaleMarginPct) / 100)),
        retailPrice: Math.round(r.unitCostBdt * (1 + Math.max(0, retailMarginPct) / 100)),
      }))
    );
  };

  const updateRow = (localId: string, patch: Partial<EditableMemoRow>) => {
    setRows((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  };

  const handleLinkProduct = (localId: string, productId: string) => {
    if (!productId) {
      updateRow(localId, { matchedProductId: '' });
      return;
    }
    const found = products.find((p) => p.id === productId);
    if (!found) return;
    updateRow(localId, {
      matchedProductId: found.id,
      sku: found.sku,
      brand: found.brand,
      modelName: found.modelName,
      partType: found.partType,
      qualityGrade: found.qualityGrade,
      unit: found.baseUnit || 'pcs',
      wholesalePrice: found.wholesalePrice,
      retailPrice: found.retailPrice,
    });
  };

  const addEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        localId: makeRowId(),
        serial: prev.length + 1,
        matchedProductId: '',
        sku: '',
        brand: 'Generic',
        modelName: '',
        partType: 'General',
        qualityGrade: 'Standard',
        unit: 'pcs',
        qty: 1,
        unitCostBdt: 0,
        wholesalePrice: 0,
        retailPrice: 0,
      },
    ]);
  };

  const removeRow = (localId: string) => {
    setRows((prev) =>
      prev.filter((r) => r.localId !== localId).map((r, idx) => ({ ...r, serial: idx + 1 }))
    );
  };

  const totals = useMemo(() => {
    const subtotal = rows.reduce((sum, r) => sum + Math.max(0, r.qty) * Math.max(0, r.unitCostBdt), 0);
    const totalUnits = rows.reduce((sum, r) => sum + Math.max(0, Math.round(r.qty)), 0);
    const newCount = rows.filter((r) => !r.matchedProductId && r.modelName.trim()).length;
    const matchCount = rows.filter((r) => Boolean(r.matchedProductId)).length;
    return {
      subtotal,
      grandTotal: Math.max(0, subtotal - Math.max(0, discount)),
      totalUnits,
      newCount,
      matchCount,
    };
  }, [rows, discount]);

  const handleDownloadCsv = () => {
    const safeInv = (invoiceNo || 'memo_scan').replace(/[^a-zA-Z0-9_-]+/g, '_');
    exportCsvFile(
      `${safeInv}_${invoiceDate || 'today'}.csv`,
      [
        'SL',
        'Action',
        'SKU',
        'Brand',
        'Model Name',
        'Category',
        'Grade',
        'Unit',
        'Qty',
        'Unit Cost BDT',
        'Line Total BDT',
        'Wholesale Price',
        'Retail Price',
        'Supplier',
        'Invoice No',
        'Date',
      ],
      rows.map((r, idx) => [
        idx + 1,
        r.matchedProductId ? 'RESTOCK_EXISTING' : 'CREATE_NEW',
        r.sku || '',
        r.brand || 'Generic',
        r.modelName || '',
        r.partType || 'General',
        r.qualityGrade || 'Standard',
        r.unit || 'pcs',
        r.qty,
        r.unitCostBdt,
        r.qty * r.unitCostBdt,
        r.wholesalePrice,
        r.retailPrice,
        supplierName || '',
        invoiceNo || '',
        invoiceDate || '',
      ])
    );
  };

  const handleCommitStockIn = async () => {
    const valid = rows.filter((r) => r.modelName.trim().length > 0 && r.qty > 0);
    if (valid.length === 0) {
      setErrorMsg(
        L(
          'কমপক্ষে ১টি পণ্যের নাম ও পরিমাণ দিন।',
          'Add at least 1 product row with name and qty.',
          'कम से कम 1 उत्पाद का नाम और मात्रा दर्ज करें।',
          'کم از کم 1 پروڈکٹ کا نام اور مقدار درج کریں۔'
        )
      );
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      let effectiveSupplierId = selectedSupplierId;
      let effectiveSupplierName = supplierName.trim();

      if (recordPurchaseBill && !effectiveSupplierId && createSupplierIfNew && effectiveSupplierName) {
        effectiveSupplierId = await saveSupplier(orgId, {
          name: effectiveSupplierName,
          shopName: effectiveSupplierName,
          phone: 'Not provided',
          address: 'Added via Memo Photo Scan',
          currentDue: 0,
          totalPurchased: 0,
          createdBy: uid,
        });
      }
      if (effectiveSupplierId && !effectiveSupplierName) {
        effectiveSupplierName = suppliers.find((s) => s.id === effectiveSupplierId)?.name || 'Local Supplier';
      }

      const result = await applyMemoScanStockIn({
        orgId,
        uid,
        userName,
        supplierId: effectiveSupplierId || undefined,
        supplierName: effectiveSupplierName,
        invoiceNo,
        discount,
        paidAmount,
        paymentMethod,
        notes,
        recordPurchaseBill: Boolean(recordPurchaseBill && effectiveSupplierId),
        updateExistingSalePrices,
        rows: valid.map((r) => ({
          matchedProductId: r.matchedProductId || undefined,
          sku: r.sku,
          brand: r.brand,
          modelName: r.modelName,
          partType: r.partType,
          qualityGrade: r.qualityGrade,
          baseUnit: r.unit,
          qty: r.qty,
          unitCostBdt: r.unitCostBdt,
          wholesalePrice: r.wholesalePrice,
          retailPrice: r.retailPrice,
        })),
        currentProducts: products,
      });

      setDoneSummary(result);
      setStep('done');
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L(
            'স্ক্যান করা পণ্য স্টকে সেভ করা যায়নি।',
            'Failed to save scanned products to stock.',
            'स्कैन किए उत्पाद स्टॉक में सेव नहीं हो सके।',
            'اسکین شدہ پروڈکٹس اسٹاک میں محفوظ نہیں ہو سکے۔'
          )
        )
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[env(safe-area-inset-top,0px)] sm:pt-4 overflow-hidden">
      <div className="bg-white dark:bg-slate-900 border-0 sm:border border-slate-200 dark:border-slate-800 rounded-none sm:rounded-2xl w-full max-w-5xl h-full max-h-full sm:h-auto sm:max-h-[94dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <ScanLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {L(
                  'মেমোর ছবি → CSV ও সরাসরি স্টক-ইন',
                  'Purchase Memo Photo → CSV & Direct Stock-In',
                  'खरीद मेमो फ़ोटो → CSV व सीधा स्टॉक-इन',
                  'خریداری میمو تصویر → CSV اور براہ راست اسٹاک ان'
                )}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {L(
                  'বাংলা, ইংরেজি, হিন্দি বা উর্দু ক্রয় মেমোর ছবি তুলে সিরিয়াল বাই সিরিয়াল স্টকে যোগ করুন',
                  'Snap any Bengali, English, Hindi or Urdu handwritten/printed memo to extract rows & stock in',
                  'बांग्ला, अंग्रेज़ी, हिंदी या उर्दू खरीद मेमो की फ़ोटो लेकर सीरियल क्रम में स्टॉक में जोड़ें',
                  'بنگلہ، انگریزی، ہندی یا اردو خریداری میمو کی تصویر لے کر ترتیب وار اسٹاک میں شامل کریں'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* STEP 1: Capture / Upload */}
          {step === 'capture' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="min-h-[52px] inline-flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-semibold"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{L('ক্যামেরা দিয়ে ছবি তুলুন', 'Take Memo Photo', 'कैमरा से फ़ोटो लें', 'کیمرہ سے تصویر لیں')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => (liveCameraOn ? stopLiveCamera() : void startLiveCamera())}
                  className="min-h-[52px] inline-flex items-center justify-center gap-2 px-4 py-3 bg-slate-900 dark:bg-slate-800 hover:opacity-90 text-white rounded-xl text-xs sm:text-sm font-semibold"
                >
                  {liveCameraOn ? <VideoOff className="w-4 h-4 shrink-0" /> : <Video className="w-4 h-4 shrink-0" />}
                  <span>
                    {liveCameraOn
                      ? L('লাইভ ক্যামেরা বন্ধ', 'Stop Camera', 'कैमरा बंद करें', 'کیمرہ بند کریں')
                      : L('লাইভ ক্যামেরা খুলুন', 'Open Live Camera', 'लाइव कैमरा खोलें', 'لائیو کیمرہ کھولیں')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[52px] inline-flex items-center justify-center gap-2 px-4 py-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl text-xs sm:text-sm font-semibold"
                >
                  <ImagePlus className="w-4 h-4 shrink-0" />
                  <span>{L('গ্যালারি / ছবি আপলোড', 'Upload from Gallery', 'गैलरी से अपलोड', 'گیلری سے اپ لوڈ')}</span>
                </button>
              </div>

              {liveCameraOn && (
                <div className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-black relative">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full max-h-[380px] object-contain mx-auto"
                  />
                  <div className="absolute inset-x-0 bottom-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => void captureFromLiveVideo()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-full shadow-lg"
                    >
                      <Camera className="w-4 h-4" />
                      {L('এখনই ছবি তুলুন', 'Capture Now', 'अभी कैप्चर करें', 'ابھی تصویر لیں')}
                    </button>
                  </div>
                </div>
              )}

              {previewDataUrl ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-3">
                  <img
                    src={previewDataUrl}
                    alt="Purchase memo preview"
                    className="w-full max-h-[360px] object-contain rounded-lg bg-white dark:bg-slate-900"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDataUrl('');
                        setImagePayload(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {L('অন্য ছবি নিন', 'Retake / Change', 'दूसरी फ़ोटो लें', 'دوسری تصویر لیں')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRunOcrScan()}
                      disabled={scanning}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold rounded-xl"
                    >
                      {scanning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {scanStatusText ||
                              L('মেমো পড়া হচ্ছে...', 'Reading Memo...', 'मेमो पढ़ा जा रहा है...', 'میمو پڑھا جا رہا ہے...')}
                          </span>
                        </>
                      ) : (
                        <>
                          <ScanLine className="w-4 h-4" />
                          <span>
                            {L('মেমো স্ক্যান করে লিস্ট বানান', 'Extract Products Table', 'उत्पाद सूची बनाएं', 'پروڈکٹس فہرست بنائیں')}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : !liveCameraOn ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-10 text-center space-y-2">
                  <Camera className="w-9 h-9 text-slate-400 mx-auto" />
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {L('ভালো ফলাফলের জন্য টিপস', 'Tips for best memo accuracy', 'सटीक स्कैन के लिए सुझाव', 'درست اسکین کے لیے تجاویز')}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                    {L(
                      'মেমোটি সমতল জায়গায় রেখে পর্যাপ্ত আলোতে পুরো পাতার সোজা ছবি তুলুন। স্ক্যান শেষ হলে প্রতিটি সারি যাচাই/এডিট করতে পারবেন, CSV ডাউনলোড করতে পারবেন এবং এক ক্লিকেই সরাসরি স্টকে যোগ হবে।',
                      'Place the memo flat in bright light and capture the full page straight-on. You can edit every row, export CSV, and stock in with one tap.',
                      'मेमो को समतल रखकर अच्छी रोशनी में पूरी सीधी फ़ोटो लें। स्कैन के बाद हर पंक्ति एडिट, CSV डाउनलोड और एक टैप में स्टॉक-इन करें।',
                      'میمو کو ہموار جگہ پر رکھ کر اچھی روشنی میں پوری سیدھی تصویر لیں۔ اسکین کے بعد ہر سطر ترمیم، CSV ڈاؤن لوڈ اور ایک کلک میں اسٹاک ان کریں۔'
                    )}
                  </p>
                </div>
              ) : null}
            </div>
          )}

          {/* STEP 2: Review Extracted Serial Table (CSV Style) */}
          {step === 'review' && (
            <div className="space-y-4">
              {usedBrowserOcr && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                  {L(
                    'ব্রাউজার OCR দিয়ে (কোনো API কী ছাড়াই) মেমো পড়া হয়েছে। প্রিন্টেড মেমো ভালো আসে—তবুও সেভ করার আগে সংখ্যা ও দাম একবার মিলিয়ে নিন।',
                    'Scanned directly in your browser (no API key needed). Please double-check quantities and rates before saving, especially for handwritten memos.',
                    'ब्राउज़र OCR से (बिना API कुंजी) मेमो पढ़ा गया। सेव करने से पहले मात्रा और दर एक बार जांच लें।',
                    'براؤزر OCR کے ذریعے (بغیر API کلید) میمو پڑھا گیا۔ محفوظ کرنے سے پہلے مقدار اور نرخ ایک بار چیک کر لیں۔'
                  )}
                </div>
              )}
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">{L('মোট পণ্য সারি', 'Total Rows', 'कुल पंक्तियां', 'کل سطریں')}</div>
                  <div className="font-mono font-bold text-base text-slate-900 dark:text-white tabular-nums">
                    {rows.length} ({totals.totalUnits} pcs)
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900">
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    {L('নতুন SKU তৈরি', 'New SKUs', 'नए SKU', 'نئے SKU')}
                  </div>
                  <div className="font-mono font-bold text-base text-emerald-800 dark:text-emerald-200 tabular-nums">
                    {totals.newCount}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900">
                  <div className="text-[11px] text-blue-700 dark:text-blue-300">
                    {L('আগের স্টকে যোগ', 'Restock Matched', 'पुराने स्टॉक में जोड़', 'پرانے اسٹاک میں اضافہ')}
                  </div>
                  <div className="font-mono font-bold text-base text-blue-800 dark:text-blue-200 tabular-nums">
                    {totals.matchCount}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">{L('মোট ক্রয় মূল্য', 'Grand Total', 'कुल खरीद राशि', 'کل خریداری رقم')}</div>
                  <div className="font-mono font-bold text-base text-slate-900 dark:text-white tabular-nums">
                    {formatBdt(totals.grandTotal)}
                  </div>
                </div>
              </div>

              {/* Memo Header Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    {L('সাপ্লায়ার / দোকানের নাম', 'Supplier Name', 'सप्लायर नाम', 'سپلائر کا نام')}
                  </label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder={L('মেমো থেকে পাওয়া নাম', 'Supplier name', 'सप्लायर नाम', 'سپلائر نام')}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    {L('মেমো / ইনভয়েস নং', 'Memo / Invoice No', 'मेमो / बिल नं', 'میمو / بل نمبر')}
                  </label>
                  <input
                    type="text"
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    {L(`ডিসকাউন্ট (${getActiveCurrencySymbol()})`, `Discount (${getActiveCurrencySymbol()})`, `छूट (${getActiveCurrencySymbol()})`, `رعایت (${getActiveCurrencySymbol()})`)}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={discount}
                    onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    {L(`নগদ জমা / পেইড (${getActiveCurrencySymbol()})`, `Paid Amount (${getActiveCurrencySymbol()})`, `भुगतान राशि (${getActiveCurrencySymbol()})`, `ادا شدہ رقم (${getActiveCurrencySymbol()})`)}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>

              {/* Margin Helper + Export CSV + Add Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-slate-500">
                    {L('অটো বিক্রয়মূল্য মার্জিন:', 'Auto Price Margin:', 'ऑटो मूल्य मार्जिन:', 'خودکار قیمت مارجن:')}
                  </span>
                  <label className="inline-flex items-center gap-1 text-[11px]">
                    <span>W%</span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={wholesaleMarginPct}
                      onChange={(e) => setWholesaleMarginPct(Math.max(0, Number(e.target.value) || 0))}
                      className="w-14 px-1.5 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px]">
                    <span>R%</span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={retailMarginPct}
                      onChange={(e) => setRetailMarginPct(Math.max(0, Number(e.target.value) || 0))}
                      className="w-14 px-1.5 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={applyMarginToAllNew}
                    className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold"
                  >
                    {L('সব সারিতে বসাও', 'Apply %', 'सभी पर लागू करें', 'سب پر لاگو کریں')}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={addEmptyRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {L('সারি যোগ', 'Add Row', 'पंक्ति जोड़ें', 'سطر شامل کریں')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {L('CSV ডাউনলোড', 'Download CSV', 'CSV डाउनलोड', 'CSV ڈاؤن لوڈ')}
                  </button>
                </div>
              </div>

              {/* Mobile Stacked Cards (< md) */}
              <div className="md:hidden space-y-2.5">
                {rows.map((r, idx) => (
                  <div
                    key={r.localId}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-slate-500">#{idx + 1}</span>
                        <span
                          className={`text-[11px] font-semibold truncate ${
                            r.matchedProductId ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {r.matchedProductId
                            ? L('আগের স্টকে যোগ হবে', 'Restock Existing', 'पुराने स्टॉक में जोड़', 'پرانے اسٹاک میں اضافہ')
                            : L('নতুন SKU তৈরি হবে', 'Create New SKU', 'नया SKU बनेगा', 'نیا SKU بنے گا')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeRow(r.localId)}
                        aria-label="Remove row"
                        className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <select
                      value={r.matchedProductId}
                      onChange={(e) => handleLinkProduct(r.localId, e.target.value)}
                      className="w-full px-2 py-1.5 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      <option value="">
                        {L('+ নতুন পণ্য হিসেবে যোগ করুন', '+ Create as New Product', '+ नए उत्पाद के रूप में जोड़ें', '+ نئے پروڈکٹ کے طور پر شامل کریں')}
                      </option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.brand} {p.modelName} (Stock: {p.stockQty})
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={r.modelName}
                      onChange={(e) => updateRow(r.localId, { modelName: e.target.value })}
                      placeholder="Product / Model name"
                      className="w-full px-2.5 py-1.5 font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={r.brand}
                        onChange={(e) => updateRow(r.localId, { brand: e.target.value })}
                        placeholder="Brand"
                        className="w-full px-2 py-1.5 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={r.sku}
                        onChange={(e) => updateRow(r.localId, { sku: e.target.value })}
                        placeholder="SKU (auto if empty)"
                        className="w-full px-2 py-1.5 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-slate-500">Qty</label>
                        <input
                          type="number"
                          min={1}
                          value={r.qty}
                          onChange={(e) => updateRow(r.localId, { qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                          className="w-full px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Cost {getActiveCurrencySymbol()}</label>
                        <input
                          type="number"
                          min={0}
                          value={r.unitCostBdt}
                          onChange={(e) => updateRow(r.localId, { unitCostBdt: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                          className="w-full px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Whsl {getActiveCurrencySymbol()}</label>
                        <input
                          type="number"
                          min={0}
                          value={r.wholesalePrice}
                          onChange={(e) => updateRow(r.localId, { wholesalePrice: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                          className="w-full px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Retail {getActiveCurrencySymbol()}</label>
                        <input
                          type="number"
                          min={0}
                          value={r.retailPrice}
                          onChange={(e) => updateRow(r.localId, { retailPrice: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                          className="w-full px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Serial Table (md+) */}
              <div className="hidden md:block border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="px-2.5 py-2 text-start font-medium">SL</th>
                      <th className="px-2.5 py-2 text-start font-medium">Match</th>
                      <th className="px-2.5 py-2 text-start font-medium">Product / Model</th>
                      <th className="px-2.5 py-2 text-start font-medium">Brand</th>
                      <th className="px-2.5 py-2 text-start font-medium">SKU</th>
                      <th className="px-2.5 py-2 text-end font-medium">Qty</th>
                      <th className="px-2.5 py-2 text-end font-medium">Cost {getActiveCurrencySymbol()}</th>
                      <th className="px-2.5 py-2 text-end font-medium">Whsl {getActiveCurrencySymbol()}</th>
                      <th className="px-2.5 py-2 text-end font-medium">Retail {getActiveCurrencySymbol()}</th>
                      <th className="px-2.5 py-2 text-end font-medium">Total {getActiveCurrencySymbol()}</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((r, idx) => (
                      <tr key={r.localId}>
                        <td className="px-2.5 py-2 font-mono text-slate-500">{idx + 1}</td>
                        <td className="px-2 py-2">
                          <select
                            value={r.matchedProductId}
                            onChange={(e) => handleLinkProduct(r.localId, e.target.value)}
                            className={`max-w-[140px] px-1.5 py-1 text-[11px] rounded border bg-slate-50 dark:bg-slate-950 ${
                              r.matchedProductId
                                ? 'border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                                : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            <option value="">New SKU</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.sku} · {p.modelName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={r.modelName}
                            onChange={(e) => updateRow(r.localId, { modelName: e.target.value })}
                            className="w-full min-w-[160px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={r.brand}
                            onChange={(e) => updateRow(r.localId, { brand: e.target.value })}
                            className="w-24 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={r.sku}
                            onChange={(e) => updateRow(r.localId, { sku: e.target.value })}
                            placeholder="Auto"
                            className="w-24 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={1}
                            value={r.qty}
                            onChange={(e) => updateRow(r.localId, { qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                            className="w-16 px-2 py-1 text-end font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            value={r.unitCostBdt}
                            onChange={(e) => updateRow(r.localId, { unitCostBdt: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                            className="w-20 px-2 py-1 text-end font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            value={r.wholesalePrice}
                            onChange={(e) => updateRow(r.localId, { wholesalePrice: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                            className="w-20 px-2 py-1 text-end font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            value={r.retailPrice}
                            onChange={(e) => updateRow(r.localId, { retailPrice: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                            className="w-20 px-2 py-1 text-end font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-2.5 py-2 text-end font-mono tabular-nums font-semibold whitespace-nowrap">
                          {formatBdt(r.qty * r.unitCostBdt)}
                        </td>
                        <td className="px-2 py-2 text-end">
                          <button
                            type="button"
                            onClick={() => removeRow(r.localId)}
                            aria-label="Remove row"
                            className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Optional Purchase Bill / Supplier Khata Integration */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordPurchaseBill}
                    onChange={(e) => setRecordPurchaseBill(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    {L(
                      'স্টকে যোগ করার পাশাপাশি ক্রয় বিল ও সাপ্লায়ার খাতায় হিসাব সেভ করুন',
                      'Also save official Purchase Bill & update Supplier Khata',
                      'स्टॉक के साथ आधिकारिक खरीद बिल व सप्लायर खाता भी सेव करें',
                      'اسٹاک کے ساتھ باضابطہ خریداری بل اور سپلائر کھاتہ بھی محفوظ کریں'
                    )}
                  </span>
                </label>

                {recordPurchaseBill && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <select
                      value={selectedSupplierId}
                      onChange={(e) => setSelectedSupplierId(e.target.value)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="">
                        {supplierName
                          ? L(
                              `+ নতুন সাপ্লায়ার: ${supplierName}`,
                              `+ New Supplier: ${supplierName}`,
                              `+ नया सप्लायर: ${supplierName}`,
                              `+ نیا سپلائر: ${supplierName}`
                            )
                          : L('সাপ্লায়ার নির্বাচন করুন', 'Select Supplier', 'सप्लायर चुनें', 'سپلائر منتخب کریں')}
                      </option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as LedgerPaymentMethod)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="JazzCash">JazzCash</option>
                      <option value="Easypaisa">Easypaisa</option>
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Rocket">Rocket</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>

                    {!selectedSupplierId && supplierName && (
                      <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={createSupplierIfNew}
                          onChange={(e) => setCreateSupplierIfNew(e.target.checked)}
                        />
                        <span>{L('নতুন সাপ্লায়ার তৈরি করো', 'Auto-create supplier', 'नया सप्लायर बनाएं', 'نیا سپلائر بنائیں')}</span>
                      </label>
                    )}
                  </div>
                )}

                <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateExistingSalePrices}
                    onChange={(e) => setUpdateExistingSalePrices(e.target.checked)}
                  />
                  <span>
                    {L(
                      'আগে থাকা পণ্যের পাইকারি ও খুচরা বিক্রয়মূল্যও আপডেট করুন',
                      'Also update wholesale & retail prices for matched existing products',
                      'मौजूदा उत्पादों के थोक व खुदरा भाव भी अपडेट करें',
                      'موجودہ پروڈکٹس کی ہول سیل اور ریٹیل قیمتیں بھی اپ ڈیٹ کریں'
                    )}
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* STEP 3: Done */}
          {step === 'done' && doneSummary && (
            <div className="py-8 px-4 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {L(
                    'মেমোর সব পণ্য সফলভাবে স্টকে যোগ হয়েছে!',
                    'All memo products have been stocked in!',
                    'मेमो के सभी उत्पाद सफलतापूर्वक स्टॉक में जुड़ गए!',
                    'میمو کے تمام پروڈکٹس کامیابی سے اسٹاک میں شامل ہو گئے!'
                  )}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  {L(
                    `${doneSummary.createdCount}টি নতুন SKU তৈরি · ${doneSummary.updatedCount}টি আগের পণ্যে স্টক আপডেট · মোট ${doneSummary.totalUnitsAdded} পিস যোগ হয়েছে।`,
                    `${doneSummary.createdCount} new SKU(s) created · ${doneSummary.updatedCount} existing product(s) restocked · ${doneSummary.totalUnitsAdded} total units added.`,
                    `${doneSummary.createdCount} नए SKU बने · ${doneSummary.updatedCount} पुराने उत्पाद अपडेट · कुल ${doneSummary.totalUnitsAdded} यूनिट जुड़े।`,
                    `${doneSummary.createdCount} نئے SKU بنے · ${doneSummary.updatedCount} پرانے پروڈکٹس اپ ڈیٹ · کل ${doneSummary.totalUnitsAdded} یونٹس شامل ہوئے۔`
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-4 h-4" />
                  {L('CSV ফাইল ডাউনলোড', 'Download CSV Backup', 'CSV बैकअप डाउनलोड', 'CSV بیک اپ ڈاؤن لوڈ')}
                </button>
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <Camera className="w-4 h-4" />
                  {L('আরেকটি মেমো স্ক্যান করুন', 'Scan Another Memo', 'दूसरा मेमो स्कैन करें', 'دوسرا میمو اسکین کریں')}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold"
                >
                  {L('সম্পন্ন', 'Done', 'पूर्ण', 'مکمل')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions for Review Step */}
        {step === 'review' && (
          <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:pb-3">
            <button
              type="button"
              onClick={() => setStep('capture')}
              disabled={saving}
              className="px-3.5 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {L('← অন্য ছবি', '← Change Photo', '← फ़ोटो बदलें', 'تصویر بدلیں →')}
            </button>

            <button
              type="button"
              onClick={() => void handleCommitStockIn()}
              disabled={saving || rows.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold rounded-xl"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{L('স্টকে যোগ হচ্ছে...', 'Saving to Stock...', 'स्टॉक में जुड़ रहा है...', 'اسٹاک میں شامل ہو رہا ہے...')}</span>
                </>
              ) : (
                <>
                  <PackagePlus className="w-4 h-4" />
                  <span>
                    {L(
                      `সরাসরি স্টকে যোগ করুন (${rows.length}টি)`,
                      `Stock In All (${rows.length} rows)`,
                      `सभी स्टॉक इन करें (${rows.length})`,
                      `سب اسٹاک ان کریں (${rows.length})`
                    )}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
