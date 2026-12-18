import { clearGoogleAccessToken } from '../firebase';
import type { StoreSettings } from '../types';
import { buildFullShopBackupPayload } from './erpService';

export interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    clearGoogleAccessToken();
    throw new DriveAuthExpiredError();
  }

  if (!res.ok) {
    let errText = `Google Drive request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body?.error?.message) errText = body.error.message;
    } catch {
      // ignore json parse failure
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
    )}&orderBy=modifiedTime desc&pageSize=25&fields=files(id,name,size,createdTime,modifiedTime,webViewLink)`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files || [];
}

export async function uploadShopBackupToDrive(params: {
  accessToken: string;
  orgId: string;
  settings: StoreSettings;
}): Promise<{ file: DriveBackupFile; counts: Record<string, number> }> {
  const { accessToken, orgId, settings } = params;
  const payload = await buildFullShopBackupPayload(orgId, settings);
  const folderId = await ensureBackupFolder(accessToken);

  const metadata = {
    name: payload.filename,
    parents: [folderId],
    mimeType: 'application/json',
    description: `HishabDesk store backup for ${settings.shopName} (${orgId})`,
    appProperties: {
      hishabdeskBackup: 'true',
      orgId: orgId.slice(0, 100),
    },
  };

  const boundary = `hishabdesk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    payload.jsonString,
    `--${boundary}--`,
  ].join('\r\n');

  const uploadRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,createdTime,modifiedTime,webViewLink',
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
  return { file, counts: payload.counts };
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
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function deleteDriveBackupFile(accessToken: string, fileId: string): Promise<void> {
  await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}
