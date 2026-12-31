declare const __APP_VERSION__: string | undefined;

const RAW_VERSION =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__
    ? String(__APP_VERSION__).trim().replace(/^v/i, '')
    : '26.1.0';

function toCompactVersion(raw: string): string {
  const parts = raw.split('.').filter(Boolean);
  if (parts.length === 3 && parts[2] === '0') {
    return `${parts[0]}.${parts[1]}`;
  }
  return raw;
}

function toSemverVersion(raw: string): string {
  const parts = raw.split('.').filter(Boolean);
  if (parts.length === 2) {
    return `${parts[0]}.${parts[1]}.0`;
  }
  return raw;
}

export const APP_VERSION = toCompactVersion(RAW_VERSION);
export const APP_VERSION_SEMVER = toSemverVersion(RAW_VERSION);
export const APP_VERSION_LABEL = `v${APP_VERSION}`;
