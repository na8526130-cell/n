/**
 * ABEMA Stream Relay Worker (Personal / Self-hosted)
 *
 * - HTTPS + strict ABEMA host allowlist (no open proxy)
 * - Supports /health (shows Cloudflare PoP / country) and /proxy?url=...
 * - Rewrites HLS (.m3u8) playlist URLs for allowlisted hosts
 * - Does NOT bypass DRM, forge tokens, or rewrite abematv-license:// URIs
 *
 * Recommended env var in Cloudflare Dashboard / wrangler.toml:
 *   ALLOWED_ORIGIN = "https://your-app-domain.example"
 */

const ALLOWED_HOSTS = new Set([
  'abema.tv',
  'www.abema.tv',
  'api.p-c3-e.abema-tv.com',
  'image.p-c2-x.abema-tv.com',
  'linear-abematv.akamaized.net',
  'ds-linear-abematv.akamaized.net',
  'vod-abematv.akamaized.net',
  'ds-vod-abematv.akamaized.net',
]);

function isIpLiteral(hostname) {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(':') || hostname.startsWith('[')) return true;
  return false;
}

function validateTargetUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || isIpLiteral(host)) return null;
  if (!ALLOWED_HOSTS.has(host)) return null;
  return parsed;
}

function resolveCorsOrigin(request, env) {
  const configured = (env && env.ALLOWED_ORIGIN ? String(env.ALLOWED_ORIGIN) : '*').trim();
  const reqOrigin = request.headers.get('Origin') || '';
  if (configured === '*') {
    return reqOrigin || '*';
  }
  const allowList = configured
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (reqOrigin && allowList.includes(reqOrigin)) {
    return reqOrigin;
  }
  return allowList[0] || '';
}

function corsHeaders(request, env) {
  const origin = resolveCorsOrigin(request, env);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(data, status, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request, env),
    },
  });
}

function toProxyUrl(targetUrl, workerOrigin) {
  return `${workerOrigin}/proxy?url=${encodeURIComponent(targetUrl)}`;
}

function rewriteM3u8(body, baseUrl, workerOrigin) {
  const lines = body.split(/\r?\n/);
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." only for allowlisted https:// media/subtitle lines
      // Explicitly leave #EXT-X-KEY (e.g., abematv-license://) untouched
      if (trimmed.startsWith('#')) {
        if (trimmed.startsWith('#EXT-X-KEY:')) {
          return line;
        }
        return line.replace(/URI="([^"]+)"/g, (full, uri) => {
          if (uri.startsWith('abematv-license://')) return full;
          try {
            const abs = new URL(uri, baseUrl).toString();
            if (!validateTargetUrl(abs)) return full;
            return `URI="${toProxyUrl(abs, workerOrigin)}"`;
          } catch {
            return full;
          }
        });
      }

      // Segment or variant playlist line
      if (trimmed.startsWith('abematv-license://')) return line;
      try {
        const abs = new URL(trimmed, baseUrl).toString();
        if (!validateTargetUrl(abs)) return line;
        return toProxyUrl(abs, workerOrigin);
      } catch {
        return line;
      }
    })
    .join('\n');
}

export default {
  async fetch(request, env) {
    const method = request.method.toUpperCase();

    if (method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(request, env),
      });
    }

    if (method !== 'GET' && method !== 'HEAD') {
      return jsonResponse({ ok: false, message: 'Method not allowed' }, 405, request, env);
    }

    // Enforce ALLOWED_ORIGIN when configured (non-wildcard)
    const configuredOrigin = (env && env.ALLOWED_ORIGIN ? String(env.ALLOWED_ORIGIN) : '*').trim();
    const reqOrigin = request.headers.get('Origin');
    if (configuredOrigin !== '*' && reqOrigin) {
      const allowList = configuredOrigin.split(',').map((s) => s.trim()).filter(Boolean);
      if (!allowList.includes(reqOrigin)) {
        return jsonResponse({ ok: false, message: 'Origin not allowed' }, 403, request, env);
      }
    }

    const reqUrl = new URL(request.url);

    if (reqUrl.pathname === '/' || reqUrl.pathname === '/health') {
      const cf = request.cf || {};
      return jsonResponse(
        {
          ok: true,
          service: 'abema-relay-worker',
          colo: cf.colo || 'unknown',
          country: cf.country || 'unknown',
        },
        200,
        request,
        env
      );
    }

    if (reqUrl.pathname !== '/proxy') {
      return jsonResponse({ ok: false, message: 'Not found' }, 404, request, env);
    }

    const rawTarget = reqUrl.searchParams.get('url') || '';
    const validated = validateTargetUrl(rawTarget);
    if (!validated) {
      return jsonResponse(
        { ok: false, message: 'Disallowed or invalid target URL' },
        400,
        request,
        env
      );
    }

    const upstreamHeaders = new Headers();
    upstreamHeaders.set('Origin', 'https://abema.tv');
    upstreamHeaders.set('Referer', 'https://abema.tv/');
    upstreamHeaders.set(
      'User-Agent',
      request.headers.get('User-Agent') || 'Mozilla/5.0 (compatible; AbemaRelayWorker/1.0)'
    );
    const range = request.headers.get('Range');
    if (range) {
      upstreamHeaders.set('Range', range);
    }

    let currentUrl = validated.toString();
    let upstreamRes;

    try {
      for (let hop = 0; hop <= 3; hop++) {
        upstreamRes = await fetch(currentUrl, {
          method,
          headers: upstreamHeaders,
          redirect: 'manual',
        });

        if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
          const loc = upstreamRes.headers.get('location');
          if (!loc) break;
          const next = new URL(loc, currentUrl).toString();
          if (!validateTargetUrl(next)) {
            return jsonResponse({ ok: false, message: 'Blocked redirect host' }, 403, request, env);
          }
          currentUrl = next;
          continue;
        }
        break;
      }
    } catch {
      return jsonResponse({ ok: false, message: 'Upstream fetch failed' }, 502, request, env);
    }

    if (!upstreamRes) {
      return jsonResponse({ ok: false, message: 'No upstream response' }, 502, request, env);
    }

    const contentType = upstreamRes.headers.get('content-type') || '';
    const isM3u8 =
      currentUrl.toLowerCase().includes('.m3u8') ||
      contentType.toLowerCase().includes('mpegurl');

    const outHeaders = new Headers(corsHeaders(request, env));
    outHeaders.set('Cache-Control', isM3u8 ? 'no-store' : 'public, max-age=30');
    if (contentType) outHeaders.set('Content-Type', contentType);
    const contentRange = upstreamRes.headers.get('content-range');
    if (contentRange) outHeaders.set('Content-Range', contentRange);

    if (isM3u8 && upstreamRes.ok && method === 'GET') {
      const text = await upstreamRes.text();
      const rewritten = rewriteM3u8(text, currentUrl, reqUrl.origin);
      outHeaders.set('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      return new Response(rewritten, {
        status: upstreamRes.status,
        headers: outHeaders,
      });
    }

    const contentLength = upstreamRes.headers.get('content-length');
    if (contentLength) outHeaders.set('Content-Length', contentLength);

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: outHeaders,
    });
  },
};
