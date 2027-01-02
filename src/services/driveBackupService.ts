import { clearGoogleAccessToken } from '../firebase';
import type { StoreSettings } from '../types';
import { buildFullShopBackupPayload, type BackupFallbackSnapshot } from './erpService';

export interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
}

export interface MergeBackupResult {
  file: DriveBackupFile;
  counts: Record<string, number>;
  merged: boolean;
  addedRecords: number;
  updatedRecords: number;
  mergeCount: number;
}

const BACKUP_ARRAY_KEYS = [
  'products',
  'dealers',
  'sales',
  'shipments',
  'rmaClaims',
  'ledgerEntries',
  'suppliers',
  'purchases',
  'purchaseReturns',
  'payrolls',
  'cashClosings',
  'branches',
  'stockTransfers',
  'stockAdjustments',
  'stockMovements',
  'purchaseOrders',
  'productBundles',
  'quotations',
  'saleReturns',
  'recurringExpenses',
  'partners',
  'partnerTransactions',
  'courierSettlements',
  'periodLocks',
  'pdcCheques',
  'contraEntries',
  'fxContracts',
  'commissionSlabs',
  'priceRules',
] as const;

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveApiDisabledError extends Error {
  constructor(message = 'Google Drive API is not enabled for this app project yet.') {
    super(message);
    this.name = 'DriveApiDisabledError';
  }
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    clearGoogleAccessToken();
    throw new DriveAuthExpiredError();
  }

  if (!res.ok) {
    let errText = `Google Drive request failed (${res.status})`;
    let errReason = '';
    try {
      const body = (await res.json()) as {
        error?: {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
        };
      };
      if (body?.error?.message) errText = body.error.message;
      errReason = String(
        body?.error?.errors?.[0]?.reason || body?.error?.status || ''
      ).toLowerCase();
    } catch {
      // ignore json parse failure
    }

    const lower = `${errReason} ${errText}`.toLowerCase();
    if (
      res.status === 403 &&
      (lower.includes('insufficient') ||
        lower.includes('scope') ||
        lower.includes('invalid credentials') ||
        lower.includes('autherror'))
    ) {
      clearGoogleAccessToken();
      throw new DriveAuthExpiredError(
        'Google Drive permission scope missing or expired. Please approve Drive access again.'
      );
    }

    if (
      res.status === 403 &&
      (lower.includes('accessnotconfigured') ||
        lower.includes('service_disabled') ||
        lower.includes('has not been used in project') ||
        lower.includes('api is disabled'))
    ) {
      throw new DriveApiDisabledError(errText);
    }

    throw new Error(errText);
  }
  return res;
}

async function ensureBackupFolder(accessToken: string): Promise<string> {
  const q =
    "mimeType='application/vnd.google-apps.folder' and trashed=false and appProperties has { key='hishabdeskFolder' and value='true' }";
  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`,
    accessToken
  );
  const searchData = (await searchRes.json()) as { files?: { id: string; name: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'HishabDesk Backups',
        mimeType: 'application/vnd.google-apps.folder',
        appProperties: {
          hishabdeskFolder: 'true',
        },
      }),
    }
  );
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function listDriveBackups(accessToken: string): Promise<DriveBackupFile[]> {
  const q = "trashed=false and appProperties has { key='hishabdeskBackup' and value='true' }";
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      q
    )}&orderBy=modifiedTime desc&pageSize=25&fields=files(id,name,size,createdTime,modifiedTime,webViewLink,appProperties)`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files || [];
}

export async function findExistingShopBackup(
  accessToken: string,
  orgId: string
): Promise<DriveBackupFile | null> {
  const files = await listDriveBackups(accessToken);
  const orgFiles = files.filter(
    (f) => !f.appProperties?.orgId || f.appProperties.orgId === orgId.slice(0, 100)
  );
  if (orgFiles.length === 0) return null;
  const master = orgFiles.find((f) => f.appProperties?.isMasterBackup === 'true');
  return master || orgFiles[0];
}

function getRecordKey(item: unknown, fallbackIndex: number): string {
  if (item && typeof item === 'object') {
    const rec = item as Record<string, unknown>;
    if (typeof rec.id === 'string' && rec.id.trim()) return `id:${rec.id}`;
    if (typeof rec.memoNo === 'string' && rec.memoNo.trim()) return `memo:${rec.memoNo}`;
    if (typeof rec.sku === 'string' && rec.sku.trim()) return `sku:${rec.sku}`;
    if (typeof rec.shipmentNo === 'string' && rec.shipmentNo.trim()) return `shp:${rec.shipmentNo}`;
    if (typeof rec.claimNo === 'string' && rec.claimNo.trim()) return `rma:${rec.claimNo}`;
    if (typeof rec.invoiceNo === 'string' && rec.invoiceNo.trim()) return `inv:${rec.invoiceNo}`;
  }
  return `idx:${fallbackIndex}`;
}

function mergeBackupJson(
  previousRaw: Record<string, unknown> | null,
  currentRaw: Record<string, unknown>,
  orgId: string,
  settings: StoreSettings
): {
  mergedJsonString: string;
  counts: Record<string, number>;
  addedRecords: number;
  updatedRecords: number;
  mergeCount: number;
} {
  if (!previousRaw || typeof previousRaw !== 'object') {
    const initialCounts = (currentRaw.counts as Record<string, number>) || {};
    const initialPayload = {
      ...currentRaw,
      firstBackedUpAt: currentRaw.exportedAt,
      lastMergedAt: currentRaw.exportedAt,
      mergeCount: 1,
    };
    return {
      mergedJsonString: JSON.stringify(initialPayload, null, 2),
      counts: initialCounts,
      addedRecords: Object.values(initialCounts).reduce((a, b) => a + Number(b || 0), 0),
      updatedRecords: 0,
      mergeCount: 1,
    };
  }

  let addedRecords = 0;
  let updatedRecords = 0;
  const mergedCollections: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};

  for (const key of BACKUP_ARRAY_KEYS) {
    const prevList = Array.isArray(previousRaw[key]) ? (previousRaw[key] as unknown[]) : [];
    const currList = Array.isArray(currentRaw[key]) ? (currentRaw[key] as unknown[]) : [];

    const mergedMap = new Map<string, unknown>();
    prevList.forEach((item, idx) => {
      mergedMap.set(getRecordKey(item, idx), item);
    });

    currList.forEach((item, idx) => {
      const k = getRecordKey(item, idx);
      if (mergedMap.has(k)) {
        updatedRecords += 1;
      } else {
        addedRecords += 1;
      }
      mergedMap.set(k, item);
    });

    const combined = Array.from(mergedMap.values());
    mergedCollections[key] = combined;
    counts[key] = combined.length;
  }

  const prevMergeCount = Number(previousRaw.mergeCount) || 1;
  const mergeCount = prevMergeCount + 1;
  const nowIso = String(currentRaw.exportedAt || new Date().toISOString());

  const mergedPayload = {
    exportedAt: nowIso,
    firstBackedUpAt: previousRaw.firstBackedUpAt || previousRaw.exportedAt || nowIso,
    lastMergedAt: nowIso,
    mergeCount,
    orgId,
    shopName: settings.shopName,
    settings: {
      ...((previousRaw.settings as Record<string, unknown>) || {}),
      ...((currentRaw.settings as Record<string, unknown>) || {}),
    },
    counts,
    ...mergedCollections,
  };

  return {
    mergedJsonString: JSON.stringify(mergedPayload, null, 2),
    counts,
    addedRecords,
    updatedRecords,
    mergeCount,
  };
}

function buildMasterFilename(settings: StoreSettings, orgId: string): string {
  const safeName =
    settings.shopName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || orgId.replace(/[^a-z0-9]+/gi, '_');
  return `${safeName}_master_backup.json`;
}

export async function uploadShopBackupToDrive(params: {
  accessToken: string;
  orgId: string;
  settings: StoreSettings;
  existingFileId?: string;
  fallback?: BackupFallbackSnapshot;
}): Promise<MergeBackupResult> {
  const { accessToken, orgId, settings, existingFileId, fallback } = params;
  const payload = await buildFullShopBackupPayload(orgId, settings, fallback);
  const currentParsed = JSON.parse(payload.jsonString) as Record<string, unknown>;
  const masterFilename = buildMasterFilename(settings, orgId);

  let previousParsed: Record<string, unknown> | null = null;
  if (existingFileId) {
    try {
      const prevRes = await driveFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingFileId)}?alt=media`,
        accessToken
      );
      const prevText = await prevRes.text();
      if (prevText.trim()) {
        previousParsed = JSON.parse(prevText) as Record<string, unknown>;
      }
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) throw err;
      previousParsed = null;
    }
  }

  const merged = mergeBackupJson(previousParsed, currentParsed, orgId, settings);
  const boundary = `hishabdesk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (existingFileId) {
    const metadata = {
      name: masterFilename,
      mimeType: 'application/json',
      description: `HishabDesk master merged backup for ${settings.shopName} (${orgId})`,
      appProperties: {
        hishabdeskBackup: 'true',
        orgId: orgId.slice(0, 100),
        isMasterBackup: 'true',
      },
    };

    const multipartBody = new Blob(
      [
        `--${boundary}\r\n`,
        'Content-Type: application/json; charset=UTF-8\r\n\r\n',
        JSON.stringify(metadata),
        `\r\n--${boundary}\r\n`,
        'Content-Type: application/json; charset=UTF-8\r\n\r\n',
        merged.mergedJsonString,
        `\r\n--${boundary}--`,
      ],
      { type: `multipart/related; boundary=${boundary}` }
    );

    const updateRes = await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        existingFileId
      )}?uploadType=multipart&fields=id,name,size,createdTime,modifiedTime,webViewLink,appProperties`,
      accessToken,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );

    const file = (await updateRes.json()) as DriveBackupFile;
    return {
      file,
      counts: merged.counts,
      merged: true,
      addedRecords: merged.addedRecords,
      updatedRecords: merged.updatedRecords,
      mergeCount: merged.mergeCount,
    };
  }

  const folderId = await ensureBackupFolder(accessToken);
  const metadata = {
    name: masterFilename,
    parents: [folderId],
    mimeType: 'application/json',
    description: `HishabDesk master backup for ${settings.shopName} (${orgId})`,
    appProperties: {
      hishabdeskBackup: 'true',
      orgId: orgId.slice(0, 100),
      isMasterBackup: 'true',
    },
  };

  const multipartBody = new Blob(
    [
      `--${boundary}\r\n`,
      'Content-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\n`,
      'Content-Type: application/json; charset=UTF-8\r\n\r\n',
      merged.mergedJsonString,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );

  const uploadRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,createdTime,modifiedTime,webViewLink,appProperties',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  const file = (await uploadRes.json()) as DriveBackupFile;
  return {
    file,
    counts: merged.counts,
    merged: false,
    addedRecords: merged.addedRecords,
    updatedRecords: merged.updatedRecords,
    mergeCount: merged.mergeCount,
  };
}

export async function downloadDriveBackupFile(
  accessToken: string,
  fileId: string,
  fileName: string
): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export async function fetchDriveBackupContent(
  accessToken: string,
  fileId: string
): Promise<Record<string, unknown>> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  const text = await res.text();
  if (!text.trim()) {
    throw new Error('The selected Google Drive backup file is empty.');
  }
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JSON structure inside the selected backup file.');
  }
  return parsed as Record<string, unknown>;
}

export async function deleteDriveBackupFile(accessToken: string, fileId: string): Promise<void> {
  await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}
