import type { RuntimeConfig } from './types';

const STORAGE_KEY = 'snk-arcade-web:config:v1';

export const DEFAULT_CONFIG: RuntimeConfig = {
  siteName: 'NEO·HALL 街机厅',
  romBaseUrl: '',
  biosBaseUrl: '',
  coverBaseUrl: '',
  emulatorJsDataUrl: 'https://cdn.emulatorjs.org/latest/data/',
  emulatorJsNetplayDataUrl: 'https://cdn.emulatorjs.org/latest/data/',
  netplayServerUrl: '',
  cloudRetroUrl: '',
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  defaultMode: 'local',
  defaultCrt: false,
};

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function normalizeConfig(input: Partial<RuntimeConfig>): RuntimeConfig {
  const merged: RuntimeConfig = {
    ...DEFAULT_CONFIG,
    ...input,
  };
  return {
    ...merged,
    romBaseUrl: normalizeBaseUrl(merged.romBaseUrl),
    biosBaseUrl: normalizeBaseUrl(merged.biosBaseUrl),
    coverBaseUrl: normalizeBaseUrl(merged.coverBaseUrl),
    emulatorJsDataUrl: merged.emulatorJsDataUrl.trim() || DEFAULT_CONFIG.emulatorJsDataUrl,
    emulatorJsNetplayDataUrl:
      merged.emulatorJsNetplayDataUrl.trim() || DEFAULT_CONFIG.emulatorJsNetplayDataUrl,
    netplayServerUrl: normalizeBaseUrl(merged.netplayServerUrl),
    cloudRetroUrl: normalizeBaseUrl(merged.cloudRetroUrl),
    iceServers:
      Array.isArray(merged.iceServers) && merged.iceServers.length > 0
        ? merged.iceServers
        : DEFAULT_CONFIG.iceServers,
  };
}

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  let fileConfig: Partial<RuntimeConfig> = {};
  try {
    const res = await fetch('/config.json', { cache: 'no-store' });
    if (res.ok) {
      fileConfig = (await res.json()) as Partial<RuntimeConfig>;
    }
  } catch {
    // Fallback to defaults if config.json is absent.
  }

  let localConfig: Partial<RuntimeConfig> = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      localConfig = JSON.parse(raw) as Partial<RuntimeConfig>;
      // Engine CDN URLs are managed by config.json, not the user settings form.
      delete localConfig.emulatorJsDataUrl;
      delete localConfig.emulatorJsNetplayDataUrl;
    }
  } catch {
    // Ignore malformed local overrides.
  }

  return normalizeConfig({ ...fileConfig, ...localConfig });
}

export function saveLocalConfig(config: RuntimeConfig): void {
  const normalized = normalizeConfig(config);
  const { emulatorJsDataUrl: _d, emulatorJsNetplayDataUrl: _n, ...userEditable } = normalized;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(userEditable));
}

export function clearLocalConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function resolveRomUrl(config: RuntimeConfig, romFileName: string): string {
  if (!config.romBaseUrl) return '';
  return `${config.romBaseUrl}/${encodeURIComponent(romFileName)}`;
}

export function resolveBiosUrl(config: RuntimeConfig, biosFileName: string): string {
  if (!biosFileName) return '';
  const base = config.biosBaseUrl || config.romBaseUrl;
  if (!base) return '';
  return `${base}/${encodeURIComponent(biosFileName)}`;
}

export function resolveCoverUrl(config: RuntimeConfig, coverPath: string): string {
  if (!coverPath) return '';
  if (/^https?:\/\//i.test(coverPath) || coverPath.startsWith('/')) {
    return coverPath;
  }
  if (!config.coverBaseUrl) return '';
  return `${config.coverBaseUrl}/${coverPath.replace(/^\/+/, '')}`;
}

export function resolveThumbUrl(config: RuntimeConfig, coverPath: string): string {
  if (!coverPath) return '';
  if (coverPath.startsWith('/covers/official/')) {
    const filename = coverPath.slice('/covers/official/'.length);
    if (filename) {
      return `/covers/thumb/${filename}`;
    }
  }
  return resolveCoverUrl(config, coverPath);
}
