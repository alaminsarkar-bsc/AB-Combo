const PREFIX = 'hishabdesk_daily_drive_backup';

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function safeRead(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function getDailyBackupEnabled(orgId: string): boolean {
  const saved = safeRead(`${PREFIX}_enabled_${orgId}`);
  return saved === null ? true : saved === 'true';
}

export function setDailyBackupEnabled(orgId: string, enabled: boolean): void {
  safeWrite(`${PREFIX}_enabled_${orgId}`, String(enabled));
}

export function getLastDriveBackupAt(orgId: string): string | null {
  return safeRead(`${PREFIX}_last_at_${orgId}`);
}

export function markDriveBackupDone(orgId: string): string {
  const iso = new Date().toISOString();
  safeWrite(`${PREFIX}_last_at_${orgId}`, iso);
  safeWrite(`${PREFIX}_last_day_${orgId}`, getTodayKey());
  return iso;
}

export function dismissDailyBackupToday(orgId: string): void {
  safeWrite(`${PREFIX}_dismissed_day_${orgId}`, getTodayKey());
}

export function isDailyBackupDue(orgId: string): boolean {
  if (!orgId) return false;
  if (!getDailyBackupEnabled(orgId)) return false;
  const today = getTodayKey();
  if (safeRead(`${PREFIX}_last_day_${orgId}`) === today) return false;
  if (safeRead(`${PREFIX}_dismissed_day_${orgId}`) === today) return false;
  return true;
}

export function formatLastBackupTime(iso: string | null, lang: 'bn' | 'en' | 'hi' | 'ur'): string {
  if (!iso) {
    if (lang === 'bn') return 'এখনো নেওয়া হয়নি';
    if (lang === 'hi') return 'अभी नहीं लिया गया';
    if (lang === 'ur') return 'ابھی تک نہیں لیا گیا';
    return 'Not yet backed up';
  }
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    const locale = lang === 'bn' ? 'bn-BD' : lang === 'hi' ? 'hi-IN' : lang === 'ur' ? 'ur-PK' : 'en-GB';
    return dt.toLocaleString(locale, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
