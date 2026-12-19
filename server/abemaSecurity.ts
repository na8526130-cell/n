const EXACT_ALLOWED_HOSTS = new Set([
  'abema.tv',
  'www.abema.tv',
  'api.p-c3-e.abema-tv.com',
  'image.p-c2-x.abema-tv.com',
  'linear-abematv.akamaized.net',
  'ds-linear-abematv.akamaized.net',
  'vod-abematv.akamaized.net',
  'ds-vod-abematv.akamaized.net',
]);

const ALLOWED_SUFFIXES = [
  '.abema-tv.com',
  '.abema.tv',
  '.abema.io',
  '.akamaized.net',
];

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export function isValidId(value: string | undefined): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

function isIpLiteral(hostname: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(':') || hostname.startsWith('[')) return true;
  return false;
}

export function validateAllowedAbemaUrl(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || isIpLiteral(host)) return null;

  const allowed =
    EXACT_ALLOWED_HOSTS.has(host) ||
    ALLOWED_SUFFIXES.some((suffix) => host.endsWith(suffix));

  if (!allowed) return null;
  return parsed;
}

export async function safeFetchText(
  url: string,
  options: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxBytes?: number;
  } = {}
): Promise<{
  status: number;
  ok: boolean;
  contentType: string;
  body: string;
  finalUrl: string;
}> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxBytes = options.maxBytes ?? 2 * 1024 * 1024;
  let currentUrl = url;
  const maxRedirects = 3;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = validateAllowedAbemaUrl(currentUrl);
    if (!validated) {
      throw new Error('許可されていないホストへのリクエストはブロックされました。');
    }

    const res = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AbemaStreamInspector/1.0)',
        Origin: 'https://abema.tv',
        Referer: 'https://abema.tv/',
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return {
          status: res.status,
          ok: false,
          contentType: res.headers.get('content-type') || '',
          body: '',
          finalUrl: validated.toString(),
        };
      }
      const nextUrl = new URL(location, validated.toString()).toString();
      if (!validateAllowedAbemaUrl(nextUrl)) {
        throw new Error('リダイレクト先が許可されていないドメインです。');
      }
      currentUrl = nextUrl;
      continue;
    }

    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error('レスポンスサイズが上限を超えました。');
        }
        chunks.push(value);
      }
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    return {
      status: res.status,
      ok: res.ok,
      contentType: res.headers.get('content-type') || '',
      body: new TextDecoder('utf-8').decode(merged),
      finalUrl: validated.toString(),
    };
  }

  throw new Error('リダイレクト回数が上限を超えました。');
}
