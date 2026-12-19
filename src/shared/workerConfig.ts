export interface WorkerConfig {
  enabled: boolean;
  baseUrl: string;
}

export const WORKER_CONFIG_KEY = 'abema_worker_relay_config_v1';
export const DEFAULT_WORKER_URL = 'https://abema.i21018775.workers.dev';

export function normalizeWorkerBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return null;
  }
  // Keep origin + optional base path without trailing slash
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function loadWorkerConfig(): WorkerConfig {
  try {
    const raw = window.localStorage.getItem(WORKER_CONFIG_KEY);
    if (!raw) {
      return { enabled: true, baseUrl: DEFAULT_WORKER_URL };
    }
    const parsed = JSON.parse(raw) as Partial<WorkerConfig>;
    const normalized =
      typeof parsed.baseUrl === 'string' ? normalizeWorkerBaseUrl(parsed.baseUrl) || '' : '';
    return {
      enabled: Boolean(parsed.enabled && normalized),
      baseUrl: normalized,
    };
  } catch {
    return { enabled: true, baseUrl: DEFAULT_WORKER_URL };
  }
}

export function saveWorkerConfig(config: WorkerConfig): void {
  try {
    window.localStorage.setItem(WORKER_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildWorkerProxyUrl(targetUrl: string, workerBaseUrl?: string): string {
  if (!workerBaseUrl) return targetUrl;
  const normalized = normalizeWorkerBaseUrl(workerBaseUrl);
  if (!normalized) return targetUrl;
  return `${normalized}/proxy?url=${encodeURIComponent(targetUrl)}`;
}
