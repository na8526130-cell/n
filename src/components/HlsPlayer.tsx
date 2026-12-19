import Hls from 'hls.js';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatBitrate,
  isValidHttpsUrl,
  parseM3u8Playlist,
} from '../shared/abemaParser';
import { buildWorkerProxyUrl } from '../shared/workerConfig';
import type { HlsVariant } from '../shared/types';
import { ThumbnailImage } from './ThumbnailImage';

interface QualityLevel {
  index: number;
  label: string;
}

type PlaybackEngine = 'auto' | 'hlsjs' | 'native';

type PlayerPhase =
  | 'idle'
  | 'checking'
  | 'playing'
  | 'encrypted'
  | 'error';

interface DiagnosticState {
  summary: string;
  detail?: string;
  keyMethod?: string;
  keyUri?: string;
  variants?: HlsVariant[];
  isPostAdStall?: boolean;
}

interface HlsPlayerProps {
  url: string;
  previewUrl?: string;
  abemaUrl?: string;
  thumbnailUrl?: string;
  channelName?: string;
  title: string;
  workerBaseUrl?: string;
  onInspectUrl?: (url: string) => void;
  onCopy?: (text: string, label: string) => void;
}

const INITIAL_TIMEOUT_MS = 8000;
const STALL_TIMEOUT_MS = 6000;

function isIosOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|EdgiOS|FxiOS/.test(ua);
  return isIos || isSafari;
}

async function probeEncryptionFromBrowser(targetUrl: string): Promise<{
  status: 'ok' | 'encrypted' | 'http_error' | 'network_error';
  httpCode?: number;
  keyMethod?: string;
  keyUri?: string;
  variants?: HlsVariant[];
  hasDiscontinuity?: boolean;
  message?: string;
}> {
  try {
    const masterRes = await fetch(targetUrl, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!masterRes.ok) {
      return {
        status: 'http_error',
        httpCode: masterRes.status,
        message: `HTTP ${masterRes.status}`,
      };
    }
    const masterText = await masterRes.text();
    const master = parseM3u8Playlist(masterText, masterRes.url || targetUrl);

    if (master.type === 'invalid') {
      return { status: 'network_error', message: 'Invalid M3U8' };
    }

    const masterCustomKey = master.keys.find((k) => {
      const m = k.method.toUpperCase();
      return m !== 'NONE' && ((k.uri || '').startsWith('abematv-license://') || m.startsWith('SAMPLE-AES'));
    });
    if (masterCustomKey) {
      return {
        status: 'encrypted',
        keyMethod: masterCustomKey.method,
        keyUri: masterCustomKey.uri,
        variants: master.variants,
      };
    }

    let hasDiscontinuity = masterText.includes('#EXT-X-DISCONTINUITY');

    if (master.type === 'master' && master.variants.length > 0) {
      // Inspect variant playlist to catch #EXT-X-KEY even if preroll ad is unencrypted
      const candidateVariants = [
        master.variants[master.variants.length - 1],
        master.variants[0],
      ].filter((v, idx, arr) => v && arr.findIndex((x) => x.url === v.url) === idx);

      for (const variant of candidateVariants) {
        try {
          const subRes = await fetch(variant.url, {
            method: 'GET',
            mode: 'cors',
            credentials: 'omit',
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          });
          if (subRes.ok) {
            const subText = await subRes.text();
            if (subText.includes('#EXT-X-DISCONTINUITY')) {
              hasDiscontinuity = true;
            }
            const sub = parseM3u8Playlist(subText, subRes.url || variant.url);
            const customKey = sub.keys.find((k) => k.method.toUpperCase() !== 'NONE');
            if (customKey) {
              return {
                status: 'encrypted',
                keyMethod: customKey.method,
                keyUri: customKey.uri,
                variants: master.variants,
                hasDiscontinuity,
              };
            }
          }
        } catch {
          // Continue to next candidate
        }
      }
      return { status: 'ok', variants: master.variants, hasDiscontinuity };
    }

    const mediaKey = master.keys.find((k) => k.method.toUpperCase() !== 'NONE');
    if (mediaKey) {
      return {
        status: 'encrypted',
        keyMethod: mediaKey.method,
        keyUri: mediaKey.uri,
        hasDiscontinuity,
      };
    }

    return { status: 'ok', hasDiscontinuity };
  } catch (err) {
    return {
      status: 'network_error',
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export function HlsPlayer({
  url,
  previewUrl,
  abemaUrl,
  thumbnailUrl,
  channelName,
  title,
  workerBaseUrl,
  onInspectUrl,
  onCopy,
}: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const stallIntervalRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(-1);
  const lastAdvanceAtRef = useRef<number>(0);
  const hasPlayedFramesRef = useRef<boolean>(false);

  const [sourceKind, setSourceKind] = useState<'main' | 'preview'>('main');
  const [engine, setEngine] = useState<PlaybackEngine>('auto');
  const [phase, setPhase] = useState<PlayerPhase>('idle');
  const [videoReady, setVideoReady] = useState(false);
  const [diagnostic, setDiagnostic] = useState<DiagnosticState | null>(null);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [activeEngineLabel, setActiveEngineLabel] = useState<string>('');
  const [forceDirectPlay, setForceDirectPlay] = useState(false);
  const [detectedVariants, setDetectedVariants] = useState<HlsVariant[] | undefined>();
  const [streamHasDiscontinuity, setStreamHasDiscontinuity] = useState(false);
  const [playbackSession, setPlaybackSession] = useState(0);

  const activeUrl = useMemo(() => {
    if (sourceKind === 'preview' && previewUrl && isValidHttpsUrl(previewUrl)) {
      return previewUrl;
    }
    return url;
  }, [sourceKind, previewUrl, url]);

  const effectiveStreamUrl = useMemo(
    () => buildWorkerProxyUrl(activeUrl, workerBaseUrl),
    [activeUrl, workerBaseUrl]
  );

  const canUseNative = useMemo(() => {
    if (typeof document === 'undefined') return false;
    const v = document.createElement('video');
    return Boolean(v.canPlayType('application/vnd.apple.mpegurl'));
  }, []);

  const clearTimers = () => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (stallIntervalRef.current !== null) {
      window.clearInterval(stallIntervalRef.current);
      stallIntervalRef.current = null;
    }
  };

  const destroyPlayer = () => {
    clearTimers();
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
  };

  useEffect(() => {
    setSourceKind('main');
  }, [url]);

  useEffect(() => {
    destroyPlayer();
    setPhase('idle');
    setVideoReady(false);
    setDiagnostic(null);
    setLevels([]);
    setSelectedLevel(-1);
    setActiveEngineLabel('');
    setForceDirectPlay(false);
    setDetectedVariants(undefined);
    setStreamHasDiscontinuity(false);
    return () => destroyPlayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl, engine]);

  const handleMidStreamStall = async (engineUsed: string) => {
    destroyPlayer();
    setVideoReady(false);
    // Re-probe the live playlist right when the ad ends / stream freezes!
    const recheck = await probeEncryptionFromBrowser(effectiveStreamUrl);
    if (recheck.status === 'encrypted') {
      const isAbemaLicense = (recheck.keyUri || '').includes('abematv-license');
      setDiagnostic({
        summary: isAbemaLicense
          ? '広告（または冒頭クリップ）終了後の本編ストリームは、ABEMA独自の暗号化キー（abematv-license://）で保護されているため、汎用ブラウザでは本編に切り替わらず停止します。'
          : `広告終了後の本編ストリームは暗号化（${recheck.keyMethod || 'AES-128'}）されており、このプレイヤーでは継続再生できません。`,
        detail: recheck.keyUri || recheck.keyMethod,
        keyMethod: recheck.keyMethod,
        keyUri: recheck.keyUri,
        variants: recheck.variants ?? detectedVariants,
        isPostAdStall: true,
      });
      setPhase('encrypted');
      return;
    }

    setDiagnostic({
      summary:
        '広告終了後またはライブ切替点（#EXT-X-DISCONTINUITY）で映像が停止しました。再読み込みするか、HLS.js / Previewをお試しください。',
      detail: `${engineUsed} / 再生停止検知`,
      variants: detectedVariants,
      isPostAdStall: true,
    });
    setPhase('error');
  };

  const startWithCheck = async (
    overrideSource?: 'main' | 'preview',
    skipProbe = false,
    overrideEngine?: PlaybackEngine
  ) => {
    const targetSource = overrideSource ?? sourceKind;
    const targetUrl =
      targetSource === 'preview' && previewUrl && isValidHttpsUrl(previewUrl)
        ? previewUrl
        : url;

    if (!isValidHttpsUrl(targetUrl)) {
      setDiagnostic({ summary: '有効なHTTPSのHLS URLではありません。' });
      setPhase('error');
      return;
    }

    destroyPlayer();
    if (overrideSource && overrideSource !== sourceKind) {
      setSourceKind(overrideSource);
    }
    if (overrideEngine && overrideEngine !== engine) {
      setEngine(overrideEngine);
    }

    setDiagnostic(null);
    setLevels([]);
    setSelectedLevel(-1);
    setVideoReady(false);
    hasPlayedFramesRef.current = false;
    lastTimeRef.current = -1;
    lastAdvanceAtRef.current = Date.now();

    if (skipProbe) {
      setForceDirectPlay(true);
      setPlaybackSession((s) => s + 1);
      setPhase('playing');
      return;
    }

    setForceDirectPlay(false);
    setPhase('checking');

    const probeUrl = buildWorkerProxyUrl(targetUrl, workerBaseUrl);
    const probe = await probeEncryptionFromBrowser(probeUrl);
    if (probe.variants) setDetectedVariants(probe.variants);
    setStreamHasDiscontinuity(Boolean(probe.hasDiscontinuity));

    if (probe.status === 'encrypted') {
      const isAbemaLicense = (probe.keyUri || '').includes('abematv-license');
      setDiagnostic({
        summary: isAbemaLicense
          ? 'このストリームはABEMA独自の暗号化キー（abematv-license://）で保護されているため、汎用ブラウザプレイヤーでは復号・再生できません。'
          : `このストリームは暗号化（${probe.keyMethod || 'AES-128'}）されており、汎用プレイヤーでは直接再生できない可能性があります。`,
        detail: probe.keyUri || probe.keyMethod,
        keyMethod: probe.keyMethod,
        keyUri: probe.keyUri,
        variants: probe.variants,
      });
      setPhase('encrypted');
      return;
    }

    if (probe.status === 'http_error') {
      setDiagnostic({
        summary:
          probe.httpCode === 403 || probe.httpCode === 451
            ? `配信サーバーがアクセスを拒否しました（HTTP ${probe.httpCode}）。地域制限または認証セッションが必要です。`
            : `M3U8の取得に失敗しました（HTTP ${probe.httpCode}）。`,
        detail: probe.message,
      });
      setPhase('error');
      return;
    }

    if (probe.status === 'network_error') {
      setDiagnostic({
        summary:
          'お使いのブラウザからM3U8を確認できませんでした（CORS制限・通信制限・または地域制限の可能性があります）。',
        detail: probe.message,
      });
      setPhase('error');
      return;
    }

    setPlaybackSession((s) => s + 1);
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing' || !videoRef.current) return;
    const video = videoRef.current;
    clearTimers();
    lastTimeRef.current = video.currentTime;
    lastAdvanceAtRef.current = Date.now();
    hasPlayedFramesRef.current = false;

    const preferNative =
      engine === 'native' || (engine === 'auto' && isIosOrSafari() && canUseNative);
    const engineLabel = preferNative && canUseNative ? 'ネイティブHLS' : 'HLS.js';

    // Initial startup timeout (before first frame renders)
    timeoutRef.current = window.setTimeout(() => {
      if (!hasPlayedFramesRef.current && video.readyState < 3) {
        destroyPlayer();
        setVideoReady(false);
        setDiagnostic({
          summary:
            '再生開始がタイムアウトしました（8秒間映像を取得できませんでした）。ABEMAの暗号化キー制限、またはブラウザの制限により直接再生できない状態です。',
          detail: `${engineLabel} / readyState: ${video.readyState}`,
        });
        setPhase('error');
      }
    }, INITIAL_TIMEOUT_MS);

    // Mid-stream / post-ad freeze detector: polls currentTime while not paused
    stallIntervalRef.current = window.setInterval(() => {
      if (video.paused || video.ended) {
        lastAdvanceAtRef.current = Date.now();
        return;
      }
      if (video.currentTime > lastTimeRef.current + 0.05) {
        lastTimeRef.current = video.currentTime;
        lastAdvanceAtRef.current = Date.now();
        hasPlayedFramesRef.current = true;
        return;
      }
      if (hasPlayedFramesRef.current && Date.now() - lastAdvanceAtRef.current >= STALL_TIMEOUT_MS) {
        clearTimers();
        void handleMidStreamStall(engineLabel);
      }
    }, 1000);

    if (preferNative && canUseNative) {
      setActiveEngineLabel('ネイティブHLS');
      video.src = effectiveStreamUrl;

      const onCanPlay = () => {
        if (timeoutRef.current !== null) {
          window.clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        setVideoReady(true);
        video.play().catch(() => {});
      };
      const onPlaying = () => {
        if (timeoutRef.current !== null) {
          window.clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        hasPlayedFramesRef.current = true;
        lastAdvanceAtRef.current = Date.now();
        setVideoReady(true);
      };
      const onNativeErr = () => {
        clearTimers();
        setVideoReady(false);
        const code = video.error?.code;
        setDiagnostic({
          summary:
            'ネイティブHLSでの再生に失敗しました。ABEMA独自のライセンスキー（DRM）保護、または地域制限の可能性があります。',
          detail: code ? `MediaError code: ${code}` : new URL(activeUrl).pathname,
        });
        setPhase('error');
      };

      video.addEventListener('canplay', onCanPlay);
      video.addEventListener('playing', onPlaying);
      video.addEventListener('error', onNativeErr);
      video.play().catch(() => {});

      return () => {
        clearTimers();
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('playing', onPlaying);
        video.removeEventListener('error', onNativeErr);
        video.pause();
        video.removeAttribute('src');
        video.load();
      };
    }

    if (Hls.isSupported()) {
      setActiveEngineLabel('HLS.js');
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferHole: 0.5,
      });
      hlsRef.current = hls;

      const onPlaying = () => {
        if (timeoutRef.current !== null) {
          window.clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        hasPlayedFramesRef.current = true;
        lastAdvanceAtRef.current = Date.now();
        setVideoReady(true);
      };
      video.addEventListener('playing', onPlaying);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const parsedLevels: QualityLevel[] = data.levels.map((lvl, idx) => {
          const res = lvl.height ? `${lvl.height}p` : '不明';
          const br = formatBitrate(lvl.bitrate);
          return { index: idx, label: `${res} (${br})` };
        });
        setLevels(parsedLevels);
        video.play().catch(() => {});
      });

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        if (timeoutRef.current !== null) {
          window.clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        setVideoReady(true);
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        clearTimers();
        setVideoReady(false);
        const httpCode = data.response?.code;
        const failedUrl = data.url || data.frag?.url || activeUrl;
        const isLicenseScheme =
          typeof failedUrl === 'string' && failedUrl.startsWith('abematv-license://');
        const isKeyError =
          data.details === Hls.ErrorDetails.KEY_LOAD_ERROR ||
          data.details === Hls.ErrorDetails.KEY_LOAD_TIMEOUT ||
          isLicenseScheme;

        const detailParts = [
          data.details,
          httpCode ? `HTTP ${httpCode}` : '',
        ].filter(Boolean);

        setDiagnostic({
          summary: isKeyError
            ? 'ABEMA独自の暗号化キー（abematv-license://）で保護されているため、汎用Webプレイヤーでは復号・再生できません。'
            : httpCode === 403 || httpCode === 451
              ? `配信サーバーがアクセスを拒否しました（HTTP ${httpCode}）。`
              : 'ストリームの読み込みに失敗しました。暗号化キー保護・広告切替制限・CORSの可能性があります。',
          detail: detailParts.join(' / '),
          isPostAdStall: hasPlayedFramesRef.current,
        });
        setPhase('error');
        hls.destroy();
        hlsRef.current = null;
      });

      hls.loadSource(effectiveStreamUrl);
      hls.attachMedia(video);

      return () => {
        clearTimers();
        video.removeEventListener('playing', onPlaying);
        hls.destroy();
        hlsRef.current = null;
      };
    }

    clearTimers();
    setDiagnostic({ summary: 'お使いのブラウザはHLS再生に対応していません。' });
    setPhase('error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, activeUrl, engine, canUseNative, forceDirectPlay, playbackSession]);

  const handleLevelChange = (value: number) => {
    setSelectedLevel(value);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = value;
    }
  };

  return (
    <div className="overflow-hidden rounded-md border border-[#1F2630] bg-[#0B0F14]">
      <div className="relative aspect-video w-full bg-[#06080B]">
        {phase === 'idle' && (
          <>
            <ThumbnailImage
              src={thumbnailUrl}
              alt={title}
              channelName={channelName}
              className="h-full w-full"
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/55 px-4 text-center backdrop-blur-[1px]">
              <button
                type="button"
                onClick={() => startWithCheck()}
                className="inline-flex items-center gap-2 rounded-md bg-[#00D67D] px-4 py-2.5 text-sm font-semibold text-[#041A10] transition-colors hover:bg-[#00BF6F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D67D] cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                ストリーム診断・再生テスト
              </button>
              <p className="max-w-md text-[11px] leading-relaxed text-[#E2E8F0]/90">
                M3U8の画質と暗号化方式を検査して再生します。広告切替や本編暗号化で停止した場合は自動で検知して案内します。
              </p>
            </div>
          </>
        )}

        {phase === 'checking' && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-[#0A0E14] px-6 text-center">
            <RefreshCw className="h-5 w-5 animate-spin text-[#00D67D]" aria-hidden="true" />
            <p className="text-xs font-medium text-[#E2E8F0]">
              M3U8と暗号化キーを診断しています...
            </p>
          </div>
        )}

        {phase === 'playing' && (
          <>
            <video
              ref={videoRef}
              controls
              playsInline
              className="h-full w-full bg-black"
              aria-label={title}
            />
            {!videoReady && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#06080B]/70 text-xs text-[#E2E8F0]">
                <RefreshCw className="h-5 w-5 animate-spin text-[#00D67D]" aria-hidden="true" />
                <span>映像読み込み中...（最大8秒で自動判定）</span>
              </div>
            )}
          </>
        )}

        {phase === 'encrypted' && diagnostic && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 overflow-y-auto bg-[#0A0E14] px-4 py-4 text-center sm:px-6">
            <KeyRound className="h-5 w-5 text-amber-400 shrink-0" aria-hidden="true" />
            <p className="max-w-md text-xs font-medium leading-relaxed text-[#F1F5F9]">
              {diagnostic.summary}
            </p>
            {diagnostic.variants && diagnostic.variants.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-mono text-[11px] text-[#00D67D]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  検出画質:{' '}
                  {diagnostic.variants
                    .map((v) => v.resolution || formatBitrate(v.bandwidth))
                    .slice(0, 4)
                    .join(' · ')}
                </span>
              </div>
            )}
            {diagnostic.detail && (
              <p className="max-w-full truncate rounded bg-[#141B24] px-2.5 py-1 font-mono text-[10px] text-[#94A3B8]">
                {diagnostic.keyMethod ? `${diagnostic.keyMethod}: ` : ''}
                {diagnostic.detail}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onCopy && (
                <button
                  type="button"
                  onClick={() => onCopy(activeUrl, 'HLS URL')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#00D67D] px-3 py-1.5 text-xs font-semibold text-[#041A10] hover:bg-[#00BF6F] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  URLコピー
                </button>
              )}
              {onInspectUrl && (
                <button
                  type="button"
                  onClick={() => onInspectUrl(activeUrl)}
                  className="rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2631] cursor-pointer"
                >
                  M3U8詳細解析
                </button>
              )}
              {previewUrl && sourceKind === 'main' && (
                <button
                  type="button"
                  onClick={() => startWithCheck('preview')}
                  className="rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2631] cursor-pointer"
                >
                  Previewを診断
                </button>
              )}
              {abemaUrl && isValidHttpsUrl(abemaUrl) && (
                <a
                  href={abemaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2631]"
                >
                  ABEMA公式
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        )}

        {phase === 'error' && diagnostic && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 overflow-y-auto bg-[#0A0E14] px-4 py-4 text-center sm:px-6">
            <AlertCircle className="h-5 w-5 text-amber-400 shrink-0" aria-hidden="true" />
            <p className="max-w-md text-xs leading-relaxed text-[#E2E8F0]">
              {diagnostic.summary}
            </p>
            {diagnostic.detail && (
              <p className="max-w-full truncate rounded bg-[#141B24] px-2.5 py-1 font-mono text-[10px] text-[#94A3B8]">
                {diagnostic.detail}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => startWithCheck(sourceKind, true, engine)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#00D67D] px-3 py-1.5 text-xs font-semibold text-[#041A10] hover:bg-[#00BF6F] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                現在位置から再読込
              </button>
              {canUseNative && engine !== 'hlsjs' && (
                <button
                  type="button"
                  onClick={() => startWithCheck(sourceKind, true, 'hlsjs')}
                  className="rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2631] cursor-pointer"
                >
                  HLS.jsで切替
                </button>
              )}
              {previewUrl && sourceKind === 'main' && (
                <button
                  type="button"
                  onClick={() => startWithCheck('preview')}
                  className="rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2631] cursor-pointer"
                >
                  Previewを試す
                </button>
              )}
              {onInspectUrl && (
                <button
                  type="button"
                  onClick={() => onInspectUrl(activeUrl)}
                  className="rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2631] cursor-pointer"
                >
                  M3U8を解析
                </button>
              )}
              {abemaUrl && isValidHttpsUrl(abemaUrl) && (
                <a
                  href={abemaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2631]"
                >
                  ABEMA公式
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Compact Source & Quality toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1F2630] px-3 py-2 text-xs text-[#94A3B8]">
        <div className="flex items-center gap-1.5">
          {previewUrl ? (
            <div className="inline-flex rounded border border-[#1F2630] bg-[#090C10] p-0.5">
              <button
                type="button"
                onClick={() => setSourceKind('main')}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  sourceKind === 'main'
                    ? 'bg-[#1E2631] text-[#F1F5F9]'
                    : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                HLS本編
              </button>
              <button
                type="button"
                onClick={() => setSourceKind('preview')}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  sourceKind === 'preview'
                    ? 'bg-[#1E2631] text-[#F1F5F9]'
                    : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                Preview
              </button>
            </div>
          ) : (
            <span className="text-[11px]">HLSソース</span>
          )}
          {phase === 'playing' && activeEngineLabel && (
            <span className="text-[11px] text-[#64748B]">
              · {activeEngineLabel}
              {workerBaseUrl ? ' · Worker経由' : ''}
              {streamHasDiscontinuity ? ' · 広告切替あり' : ''}
            </span>
          )}
          {phase !== 'playing' && workerBaseUrl && (
            <span className="text-[11px] text-[#00D67D]">· Worker経由</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {phase === 'playing' && (
            <button
              type="button"
              onClick={() => startWithCheck(sourceKind, true, engine)}
              className="inline-flex items-center gap-1 rounded border border-[#2E3744] bg-[#171D26] px-2 py-0.5 text-[11px] text-[#E2E8F0] hover:bg-[#222B38] whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              再読込
            </button>
          )}
          {phase === 'playing' && levels.length > 0 && (
            <select
              value={selectedLevel}
              onChange={(e) => handleLevelChange(Number(e.target.value))}
              aria-label="再生画質"
              className="rounded border border-[#2E3744] bg-[#171D26] px-2 py-1 text-[11px] text-[#F1F5F9] focus:border-[#00D67D] focus:outline-none"
            >
              <option value={-1}>画質: 自動</option>
              {levels.map((lvl) => (
                <option key={lvl.index} value={lvl.index}>
                  {lvl.label}
                </option>
              ))}
            </select>
          )}
          {onInspectUrl && phase === 'idle' && (
            <button
              type="button"
              onClick={() => onInspectUrl(activeUrl)}
              className="text-[11px] font-medium text-[#00D67D] hover:underline whitespace-nowrap cursor-pointer"
            >
              M3U8を解析
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
