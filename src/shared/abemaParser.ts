import type {
  ChannelCategory,
  HlsAnalysisResult,
  HlsAudioTrack,
  HlsEncryptionKey,
  HlsSegmentInfo,
  HlsVariant,
  ParsedAbemaInput,
  PlaybackLinks,
} from './types.ts';

export const CATEGORY_LABELS: Record<ChannelCategory, string> = {
  all: 'すべて',
  anime: 'アニメ',
  news: 'ニュース',
  drama: 'ドラマ・韓流',
  variety: 'バラエティ',
  sports: 'スポーツ・格闘',
  movie: '映画・音楽',
  other: 'その他',
};

export function decodeHtmlEntities(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export function classifyChannel(id: string, name: string): Exclude<ChannelCategory, 'all'> {
  const key = `${id} ${name}`.toLowerCase();
  if (
    key.includes('anime') ||
    key.includes('isekai') ||
    key.includes('pokemon') ||
    key.includes('doraemon') ||
    key.includes('crayon') ||
    key.includes('conan') ||
    key.includes('gundam') ||
    key.includes('onepiece') ||
    key.includes('naruto') ||
    key.includes('jojo') ||
    key.includes('family-anime') ||
    key.includes('アニメ') ||
    key.includes('声優')
  ) {
    return 'anime';
  }
  if (key.includes('news') || key.includes('ニュース') || key.includes('会見') || key.includes('報道')) {
    return 'news';
  }
  if (
    key.includes('drama') ||
    key.includes('asia') ||
    key.includes('k-world') ||
    key.includes('kpop') ||
    key.includes('ドラマ') ||
    key.includes('韓流') ||
    key.includes('華流') ||
    key.includes('k world')
  ) {
    return 'drama';
  }
  if (
    key.includes('sport') ||
    key.includes('fight') ||
    key.includes('sumo') ||
    key.includes('baseball') ||
    key.includes('soccer') ||
    key.includes('shogi') ||
    key.includes('mahjong') ||
    key.includes('keirin') ||
    key.includes('boat') ||
    key.includes('fishing') ||
    key.includes('スポーツ') ||
    key.includes('格闘') ||
    key.includes('大相撲') ||
    key.includes('野球') ||
    key.includes('サッカー') ||
    key.includes('麻雀') ||
    key.includes('将棋') ||
    key.includes('競輪') ||
    key.includes('ボート')
  ) {
    return 'sports';
  }
  if (
    key.includes('movie') ||
    key.includes('cinema') ||
    key.includes('music') ||
    key.includes('hiphop') ||
    key.includes('映画') ||
    key.includes('音楽') ||
    key.includes('hip hop')
  ) {
    return 'movie';
  }
  if (
    key.includes('special') ||
    key.includes('variety') ||
    key.includes('reality') ||
    key.includes('love') ||
    key.includes('バラエティ') ||
    key.includes('恋愛')
  ) {
    return 'variety';
  }
  return 'other';
}

export function buildThumbnailUrl(thumb?: {
  id?: string;
  name?: string;
  version?: string | number;
}): string | undefined {
  if (!thumb?.id || !thumb?.name) return undefined;
  const idSafe = /^[A-Za-z0-9_-]+$/.test(thumb.id);
  const nameSafe = /^[A-Za-z0-9_-]+$/.test(thumb.name);
  if (!idSafe || !nameSafe) return undefined;
  const versionPart = thumb.version ? `?version=${encodeURIComponent(String(thumb.version))}` : '';
  return `https://image.p-c2-x.abema-tv.com/image/programs/${thumb.id}/${thumb.name}.png${versionPart}`;
}

export function parseAbemaInput(rawInput: string): ParsedAbemaInput {
  const raw = rawInput.trim();
  if (!raw) return { kind: 'unknown', raw };

  // Direct M3U8 URL
  if (/^https:\/\/[^\s]+\.m3u8(\?[^\s]*)?$/i.test(raw)) {
    return { kind: 'm3u8', raw, url: raw };
  }

  // Try parsing as URL
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();
      if (host === 'abema.tv' || host === 'www.abema.tv') {
        const parts = parsed.pathname.split('/').filter(Boolean);
        // /now-on-air/{channelId}
        if (parts[0] === 'now-on-air' && parts[1]) {
          return { kind: 'channel', raw, channelId: parts[1], url: parsed.toString() };
        }
        // /channels/{channelId}/slots/{slotId}
        if (parts[0] === 'channels' && parts[1] && parts[2] === 'slots' && parts[3]) {
          return {
            kind: 'slot',
            raw,
            channelId: parts[1],
            slotId: parts[3],
            url: parsed.toString(),
          };
        }
        // /video/episode/{programId}
        if (parts[0] === 'video' && parts[1] === 'episode' && parts[2]) {
          return {
            kind: 'episode',
            raw,
            programId: parts[2],
            seriesId: parts[2].split('_')[0],
            url: parsed.toString(),
          };
        }
        // /video/title/{seriesId}
        if (parts[0] === 'video' && parts[1] === 'title' && parts[2]) {
          return {
            kind: 'series',
            raw,
            seriesId: parts[2],
            url: parsed.toString(),
          };
        }
      }
    } catch {
      return { kind: 'unknown', raw };
    }
  }

  // Episode ID format: e.g. 26-149_s1_p1
  if (/^\d+-\d+_s\d+_p\d+$/i.test(raw)) {
    return {
      kind: 'episode',
      raw,
      programId: raw,
      seriesId: raw.split('_')[0],
      url: `https://abema.tv/video/episode/${raw}`,
    };
  }

  // Series ID format: e.g. 26-149
  if (/^\d+-\d+$/.test(raw)) {
    return {
      kind: 'series',
      raw,
      seriesId: raw,
      url: `https://abema.tv/video/title/${raw}`,
    };
  }

  // Slot ID format (alphanumeric ~12-16 chars, e.g. ABqrCQwEn7Cgqm)
  if (/^[A-Za-z0-9]{12,18}$/.test(raw)) {
    return { kind: 'slot', raw, slotId: raw };
  }

  // Channel ID slug (e.g. abema-anime, abema-news)
  if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw)) {
    return {
      kind: 'channel',
      raw,
      channelId: raw,
      url: `https://abema.tv/now-on-air/${raw}`,
    };
  }

  return { kind: 'unknown', raw };
}

function escapeShellArg(val: string): string {
  return `'${val.replace(/'/g, "'\\''")}'`;
}

export function buildCliCommands(params: {
  abemaUrl: string;
  hlsUrl?: string;
  outputName?: string;
}): { ytdlp: string; ffmpeg: string; streamlink: string } {
  const safeBase = (params.outputName || 'abema_stream')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 60);

  const ytdlpTarget = params.abemaUrl || params.hlsUrl || '';
  const streamTarget = params.hlsUrl || params.abemaUrl || '';

  return {
    ytdlp: ytdlpTarget
      ? `yt-dlp -f "bestvideo+bestaudio/best" --no-part ${escapeShellArg(ytdlpTarget)}`
      : '# 対象URLが見つかりません',
    ffmpeg: params.hlsUrl
      ? `ffmpeg -headers "Origin: https://abema.tv\\r\\nReferer: https://abema.tv/\\r\\n" -i ${escapeShellArg(params.hlsUrl)} -c copy -bsf:a aac_adtstoasc ${escapeShellArg(`${safeBase}.mp4`)}`
      : '# 直接HLS URLを取得できた場合に利用できます',
    streamlink: streamTarget
      ? `streamlink --http-header "Origin=https://abema.tv" --http-header "Referer=https://abema.tv/" ${escapeShellArg(streamTarget)} best -o ${escapeShellArg(`${safeBase}.ts`)}`
      : '# 対象URLが見つかりません',
  };
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(attrString)) !== null) {
    attrs[match[1]] = match[3] !== undefined ? match[3] : match[2];
  }
  return attrs;
}

function resolvePlaylistUrl(line: string, baseUrl?: string): string {
  const trimmed = line.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (!baseUrl) return trimmed;
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return trimmed;
  }
}

export function parseM3u8Playlist(content: string, baseUrl?: string): HlsAnalysisResult {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (!lines.length || !lines[0].startsWith('#EXTM3U')) {
    return {
      type: 'invalid',
      baseUrl,
      isEndList: false,
      totalDurationSec: 0,
      segmentCount: 0,
      variants: [],
      audioTracks: [],
      keys: [],
      sampleSegments: [],
      rawLines: lines.length,
      hasDrmOrEncryption: false,
    };
  }

  let version: number | undefined;
  let targetDuration: number | undefined;
  let playlistType: string | undefined;
  let isEndList = false;
  let totalDurationSec = 0;
  let segmentCount = 0;

  const variants: HlsVariant[] = [];
  const audioTracks: HlsAudioTrack[] = [];
  const keys: HlsEncryptionKey[] = [];
  const sampleSegments: HlsSegmentInfo[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('#EXT-X-VERSION:')) {
      const n = Number(line.slice('#EXT-X-VERSION:'.length));
      if (Number.isFinite(n)) version = n;
    } else if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      const n = Number(line.slice('#EXT-X-TARGETDURATION:'.length));
      if (Number.isFinite(n)) targetDuration = n;
    } else if (line.startsWith('#EXT-X-PLAYLIST-TYPE:')) {
      playlistType = line.slice('#EXT-X-PLAYLIST-TYPE:'.length).trim();
    } else if (line === '#EXT-X-ENDLIST') {
      isEndList = true;
    } else if (line.startsWith('#EXT-X-KEY:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-KEY:'.length));
      keys.push({
        method: attrs.METHOD || 'UNKNOWN',
        uri: attrs.URI ? resolvePlaylistUrl(attrs.URI, baseUrl) : undefined,
        keyFormat: attrs.KEYFORMAT,
        iv: attrs.IV,
      });
    } else if (line.startsWith('#EXT-X-MEDIA:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-MEDIA:'.length));
      if (attrs.TYPE === 'AUDIO') {
        audioTracks.push({
          groupId: attrs['GROUP-ID'] || '',
          name: attrs.NAME || 'Audio',
          language: attrs.LANGUAGE,
          isDefault: attrs.DEFAULT === 'YES',
          autoSelect: attrs.AUTOSELECT === 'YES',
          uri: attrs.URI ? resolvePlaylistUrl(attrs.URI, baseUrl) : undefined,
        });
      }
    } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-STREAM-INF:'.length));
      const nextLine = lines[i + 1];
      if (nextLine && !nextLine.startsWith('#')) {
        const res = attrs.RESOLUTION;
        let width: number | undefined;
        let height: number | undefined;
        if (res && /^\d+x\d+$/i.test(res)) {
          const [w, h] = res.split('x').map(Number);
          width = w;
          height = h;
        }
        variants.push({
          url: resolvePlaylistUrl(nextLine, baseUrl),
          bandwidth: Number(attrs.BANDWIDTH) || 0,
          averageBandwidth: attrs['AVERAGE-BANDWIDTH']
            ? Number(attrs['AVERAGE-BANDWIDTH'])
            : undefined,
          resolution: res,
          width,
          height,
          frameRate: attrs['FRAME-RATE'] ? Number(attrs['FRAME-RATE']) : undefined,
          codecs: attrs.CODECS,
          audioGroup: attrs.AUDIO,
          subtitlesGroup: attrs.SUBTITLES,
          name: attrs.NAME,
        });
        i++;
      }
    } else if (line.startsWith('#EXTINF:')) {
      const rawInfo = line.slice('#EXTINF:'.length);
      const commaIdx = rawInfo.indexOf(',');
      const durStr = commaIdx >= 0 ? rawInfo.slice(0, commaIdx) : rawInfo;
      const segTitle = commaIdx >= 0 ? rawInfo.slice(commaIdx + 1).trim() : undefined;
      const duration = Number(durStr) || 0;
      const nextLine = lines[i + 1];
      if (nextLine && !nextLine.startsWith('#')) {
        segmentCount++;
        totalDurationSec += duration;
        if (sampleSegments.length < 15) {
          sampleSegments.push({
            uri: resolvePlaylistUrl(nextLine, baseUrl),
            duration,
            title: segTitle || undefined,
          });
        }
        i++;
      }
    }
  }

  variants.sort((a, b) => (b.height || 0) - (a.height || 0) || b.bandwidth - a.bandwidth);
  const hasDrmOrEncryption = keys.some((k) => k.method.toUpperCase() !== 'NONE');

  return {
    type: variants.length > 0 ? 'master' : 'media',
    baseUrl,
    version,
    targetDuration,
    playlistType,
    isEndList,
    totalDurationSec,
    segmentCount,
    variants,
    audioTracks,
    keys,
    sampleSegments,
    rawLines: lines.length,
    hasDrmOrEncryption,
  };
}

export function generateM3uFile(
  items: Array<{
    name: string;
    group?: string;
    logo?: string;
    hlsUrl?: string;
    id: string;
  }>
): string {
  const out: string[] = ['#EXTM3U'];
  for (const item of items) {
    if (!item.hlsUrl) continue;
    const safeName = item.name.replace(/[\r\n,]+/g, ' ').trim();
    const safeGroup = (item.group || 'ABEMA').replace(/["\r\n]+/g, '');
    const logoAttr = item.logo ? ` tvg-logo="${item.logo.replace(/"/g, '')}"` : '';
    out.push(
      `#EXTINF:-1 tvg-id="${item.id}"${logoAttr} group-title="${safeGroup}",${safeName}`
    );
    out.push('#EXTVLCOPT:http-referrer=https://abema.tv/');
    out.push(item.hlsUrl);
  }
  return out.join('\n') + '\n';
}

export function formatBitrate(bps: number): string {
  if (!bps || bps <= 0) return '-';
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  return `${Math.round(bps / 1000)} kbps`;
}

export function formatTimestampJst(unixSec?: number): string {
  if (!unixSec) return '-';
  try {
    return new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(unixSec * 1000));
  } catch {
    return '-';
  }
}

export function formatTimeOnlyJst(unixSec?: number): string {
  if (!unixSec) return '-';
  try {
    return new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(unixSec * 1000));
  } catch {
    return '-';
  }
}

export function formatDurationRange(startAt?: number, endAt?: number): string {
  if (!startAt || !endAt) return '-';
  return `${formatTimeOnlyJst(startAt)} – ${formatTimeOnlyJst(endAt)}`;
}

export function getSlotProgress(startAt?: number, endAt?: number, nowSec?: number): number {
  if (!startAt || !endAt || endAt <= startAt) return 0;
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  const ratio = (now - startAt) / (endAt - startAt);
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

export function formatRemainingMinutes(endAt?: number, nowSec?: number): string {
  if (!endAt) return '';
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  const diffSec = endAt - now;
  if (diffSec <= 0) return '終了';
  const totalMin = Math.ceil(diffSec / 60);
  if (totalMin < 60) return `残り${totalMin}分`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `残り${h}時間${m}分` : `残り${h}時間`;
}

export function formatCompactNumber(n: number | undefined): string {
  if (!n || n <= 0) return '0';
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return n.toLocaleString('ja-JP');
}

export function isValidHttpsUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizePlaybackLinks(raw: Record<string, unknown> | undefined): PlaybackLinks {
  if (!raw || typeof raw !== 'object') return {};
  const yospace = (raw.yospace ?? {}) as Record<string, unknown>;
  const pick = (v: unknown): string | undefined =>
    typeof v === 'string' && isValidHttpsUrl(v) ? v : undefined;

  return {
    hls: pick(raw.hls),
    hlsPreview: pick(raw.hlsPreview),
    dash: pick(raw.dash),
    dashIPTV: pick(raw.dashIPTV),
    yospaceHlsFPS: pick(yospace.hlsFPS),
    yospaceHlsPlayReady: pick(yospace.hlsPlayReady),
    yospaceDash: pick(yospace.dash),
  };
}
