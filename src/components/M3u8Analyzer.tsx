import { AlertTriangle, CheckCircle2, Copy, KeyRound, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  formatBitrate,
  isValidHttpsUrl,
  parseM3u8Playlist,
} from '../shared/abemaParser';
import { buildWorkerProxyUrl } from '../shared/workerConfig';
import type { HlsAnalysisResult, HlsProbeResponse } from '../shared/types';

interface M3u8AnalyzerProps {
  initialUrl?: string;
  workerBaseUrl?: string;
  onCopy: (text: string, label: string) => void;
}

type AnalyzerMode = 'browser' | 'server' | 'text';

const SAMPLE_M3U8 = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=6128000,AVERAGE-BANDWIDTH=5500000,RESOLUTION=1920x1080,FRAME-RATE=29.970,CODECS="avc1.640028,mp4a.40.2"
1080/playlist.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3128000,AVERAGE-BANDWIDTH=2800000,RESOLUTION=1280x720,FRAME-RATE=29.970,CODECS="avc1.4d401f,mp4a.40.2"
720/playlist.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1128000,RESOLUTION=640x360,FRAME-RATE=29.970,CODECS="avc1.4d401e,mp4a.40.2"
360/playlist.m3u8`;

export function M3u8Analyzer({
  initialUrl = '',
  workerBaseUrl,
  onCopy,
}: M3u8AnalyzerProps) {
  const [mode, setMode] = useState<AnalyzerMode>('browser');
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [rawText, setRawText] = useState('');
  const [baseUrlForText, setBaseUrlForText] = useState('');
  const [loading, setLoading] = useState(false);
  const [probeResponse, setProbeResponse] = useState<HlsProbeResponse | null>(null);
  const [rawManifest, setRawManifest] = useState<string>('');
  const [textAnalysis, setTextAnalysis] = useState<HlsAnalysisResult | null>(null);

  useEffect(() => {
    if (initialUrl) {
      setUrlInput(initialUrl);
      setMode('browser');
      runBrowserProbe(initialUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  const runBrowserProbe = async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    if (!isValidHttpsUrl(clean)) {
      setProbeResponse({
        ok: false,
        url: clean,
        httpStatus: 0,
        geoBlocked: false,
        message: '有効なHTTPSのM3U8 URLを入力してください。',
      });
      return;
    }

    setLoading(true);
    setProbeResponse(null);
    setRawManifest('');
    try {
      const fetchTarget = buildWorkerProxyUrl(clean, workerBaseUrl);
      const res = await fetch(fetchTarget, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
      });
      const text = await res.text();
      setRawManifest(text);

      if (res.status === 403 || res.status === 451) {
        setBaseUrlForText(clean);
        setProbeResponse({
          ok: false,
          url: clean,
          httpStatus: res.status,
          geoBlocked: true,
          message: workerBaseUrl
            ? `Worker経由での取得が拒否されました（HTTP ${res.status}）。Workerのリージョンまたはアクセス制限を確認してください。`
            : `ブラウザからの直接取得が拒否されました（HTTP ${res.status}）。地域制限またはABEMAのアクセストークンが必要な可能性があります。`,
          rawSnippet: text.slice(0, 320),
        });
        return;
      }

      if (!res.ok) {
        setProbeResponse({
          ok: false,
          url: clean,
          httpStatus: res.status,
          geoBlocked: false,
          message: `M3U8の取得に失敗しました（HTTP ${res.status}）。`,
          rawSnippet: text.slice(0, 320),
        });
        return;
      }

      const analysis = parseM3u8Playlist(text, res.url || clean);
      if (analysis.type === 'invalid') {
        setProbeResponse({
          ok: false,
          url: clean,
          httpStatus: res.status,
          geoBlocked: false,
          message: '応答が有効なM3U8プレイリスト（#EXTM3U）ではありませんでした。',
          rawSnippet: text.slice(0, 320),
        });
        return;
      }

      setProbeResponse({
        ok: true,
        url: res.url || clean,
        httpStatus: res.status,
        geoBlocked: false,
        message:
          analysis.type === 'master'
            ? `${workerBaseUrl ? 'Worker経由' : 'ブラウザ直接取得'}でマスタープレイリストを解析しました（${analysis.variants.length}画質バリエーション）。`
            : `${workerBaseUrl ? 'Worker経由' : 'ブラウザ直接取得'}でメディアプレイリストを解析しました（${analysis.segmentCount}セグメント）。`,
        analysis,
      });
    } catch (err) {
      setBaseUrlForText(clean);
      setProbeResponse({
        ok: false,
        url: clean,
        httpStatus: 0,
        geoBlocked: false,
        message:
          err instanceof Error
            ? `ブラウザ直接取得エラー: ${err.message}（CORS・通信制限・またはネットワークエラーの可能性があります。「テキスト貼り付け解析」も利用できます）`
            : 'ブラウザからの直接取得に失敗しました。',
      });
    } finally {
      setLoading(false);
    }
  };

  const runServerProbe = async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setLoading(true);
    setProbeResponse(null);
    setRawManifest('');
    try {
      const res = await fetch('/api/hls-inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean }),
      });
      const data = (await res.json()) as HlsProbeResponse;
      setProbeResponse(data);
      if (data.rawSnippet) setRawManifest(data.rawSnippet);
      if (data.geoBlocked) {
        setBaseUrlForText(clean);
      }
    } catch {
      setProbeResponse({
        ok: false,
        url: clean,
        httpStatus: 0,
        geoBlocked: false,
        message: 'サーバー解析APIへの接続に失敗しました。',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'browser') {
      runBrowserProbe(urlInput);
    } else if (mode === 'server') {
      runServerProbe(urlInput);
    }
  };

  const handleAnalyzeText = () => {
    if (!rawText.trim()) return;
    const result = parseM3u8Playlist(rawText, baseUrlForText.trim() || undefined);
    setTextAnalysis(result);
  };

  const activeAnalysis = mode === 'text' ? textAnalysis : probeResponse?.analysis;
  const hasAbemaLicense = Boolean(
    activeAnalysis?.keys.some((k) => (k.uri || '').includes('abematv-license'))
  );

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
              M3U8 プレイリスト解析
            </h1>
            <p className="mt-1 text-sm text-[#94A3B8]">
              お使いのブラウザからABEMAのM3U8を直接取得し、解像度・ビットレート・コーデック・暗号化キー情報を解析します。
            </p>
          </div>

          <div className="inline-flex self-start rounded-md border border-[#1F2630] bg-[#11161D] p-1 overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setMode('browser')}
              className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'browser'
                  ? 'bg-[#1E2631] text-[#00D67D]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              ブラウザ直接取得
            </button>
            <button
              type="button"
              onClick={() => setMode('server')}
              className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'server'
                  ? 'bg-[#1E2631] text-[#00D67D]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              サーバー経由
            </button>
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'text'
                  ? 'bg-[#1E2631] text-[#00D67D]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              テキスト解析
            </button>
          </div>
        </div>

        {mode !== 'text' ? (
          <form onSubmit={handleUrlSubmit} className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://linear-abematv.akamaized.net/channel/late-night-anime/playlist.m3u8"
              aria-label="M3U8 URL"
              className="h-12 flex-1 rounded-md border border-[#1F2630] bg-[#11161D] px-4 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#00D67D] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !urlInput.trim()}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-[#00D67D] px-6 text-sm font-semibold text-[#041A10] transition-colors hover:bg-[#00BF6F] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {loading ? '取得中...' : '解析する'}
            </button>
          </form>
        ) : (
          <div className="space-y-3 rounded-lg border border-[#1F2630] bg-[#11161D] p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <label className="text-xs font-medium text-[#CBD5E1]" htmlFor="m3u8-base">
                ベースURL（相対パス解決用・任意）
              </label>
              <button
                type="button"
                onClick={() => {
                  setRawText(SAMPLE_M3U8);
                  setBaseUrlForText('https://linear-abematv.akamaized.net/channel/example/playlist.m3u8');
                  setTextAnalysis(
                    parseM3u8Playlist(
                      SAMPLE_M3U8,
                      'https://linear-abematv.akamaized.net/channel/example/playlist.m3u8'
                    )
                  );
                }}
                className="self-start text-xs text-[#00D67D] hover:underline sm:self-auto cursor-pointer"
              >
                サンプルを読み込む
              </button>
            </div>
            <input
              id="m3u8-base"
              type="text"
              value={baseUrlForText}
              onChange={(e) => setBaseUrlForText(e.target.value)}
              placeholder="https://linear-abematv.akamaized.net/channel/.../playlist.m3u8"
              className="h-10 w-full rounded-md border border-[#1F2630] bg-[#0B0F14] px-3 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#00D67D] focus:outline-none"
            />
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={8}
              placeholder="#EXTM3U で始まるプレイリストの内容をここに貼り付けてください..."
              aria-label="M3U8テキスト"
              className="w-full rounded-md border border-[#1F2630] bg-[#0B0F14] p-3 font-mono text-xs leading-relaxed text-[#E2E8F0] placeholder-[#64748B] focus:border-[#00D67D] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAnalyzeText}
                disabled={!rawText.trim()}
                className="rounded-md bg-[#00D67D] px-5 py-2 text-xs font-semibold text-[#041A10] hover:bg-[#00BF6F] disabled:opacity-50 cursor-pointer"
              >
                テキストを解析
              </button>
            </div>
          </div>
        )}
      </section>

      {/* URL Probe Status Banner */}
      {mode !== 'text' && probeResponse && (
        <div
          className={`flex items-start gap-3 rounded-lg border px-4 py-3.5 text-xs leading-relaxed ${
            probeResponse.ok
              ? 'border-[#00D67D]/40 bg-[#00D67D]/5 text-[#E2E8F0]'
              : 'border-amber-800/60 bg-amber-950/30 text-amber-100'
          }`}
        >
          {probeResponse.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#00D67D] shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="font-medium">
              HTTP {probeResponse.httpStatus || '-'} — {probeResponse.message}
            </div>
            {!probeResponse.ok && (
              <div className="flex flex-wrap gap-3">
                {mode === 'browser' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('server');
                      runServerProbe(urlInput);
                    }}
                    className="text-[#00D67D] underline hover:opacity-85 cursor-pointer"
                  >
                    サーバー経由で再試行
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMode('text')}
                  className="text-[#00D67D] underline hover:opacity-85 cursor-pointer"
                >
                  テキスト貼り付け解析へ切り替える
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Analysis Result */}
      {activeAnalysis && activeAnalysis.type === 'invalid' && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-4 text-xs text-red-200">
          有効な #EXTM3U ヘッダーが見つかりませんでした。M3U8形式のテキストであることを確認してください。
        </div>
      )}

      {activeAnalysis && activeAnalysis.type !== 'invalid' && (
        <div className="space-y-6">
          {/* Summary Metrics */}
          <dl className="grid grid-cols-2 gap-4 rounded-lg border border-[#1F2630] bg-[#11161D] p-4 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-[#64748B]">種別</dt>
              <dd className="mt-1 text-sm font-semibold text-[#F1F5F9]">
                {activeAnalysis.type === 'master' ? 'マスタープレイリスト' : 'メディアプレイリスト'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">HLSバージョン</dt>
              <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F1F5F9]">
                {activeAnalysis.version ?? '-'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">
                {activeAnalysis.type === 'master' ? '画質バリエーション' : 'セグメント数'}
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F1F5F9]">
                {activeAnalysis.type === 'master'
                  ? `${activeAnalysis.variants.length}件`
                  : `${activeAnalysis.segmentCount}件`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B]">暗号化 / DRM</dt>
              <dd
                className={`mt-1 text-sm font-semibold ${
                  activeAnalysis.hasDrmOrEncryption ? 'text-amber-300' : 'text-[#00D67D]'
                }`}
              >
                {activeAnalysis.hasDrmOrEncryption
                  ? activeAnalysis.keys.map((k) => k.method).join(', ')
                  : '検出なし'}
              </dd>
            </div>
          </dl>

          {/* Detected Encryption Keys */}
          {activeAnalysis.keys.length > 0 && (
            <div className="rounded-lg border border-amber-800/50 bg-amber-950/20 p-4 space-y-2">
              <h2 className="inline-flex items-center gap-2 text-xs font-semibold text-amber-200">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                暗号化キー情報（#EXT-X-KEY）
              </h2>
              {hasAbemaLicense && (
                <p className="text-xs leading-relaxed text-amber-100/90">
                  ABEMA独自のライセンスキー（abematv-license://）が含まれているため、汎用HLSプレイヤーでは直接再生できません。抽出URLを yt-dlp / streamlink 等で使用してください。
                </p>
              )}
              <div className="divide-y divide-amber-900/40 font-mono text-[11px] text-amber-100/90">
                {activeAnalysis.keys.map((k, idx) => (
                  <div key={idx} className="py-2 space-y-0.5 break-all">
                    <div>METHOD: {k.method}</div>
                    {k.keyFormat && <div>KEYFORMAT: {k.keyFormat}</div>}
                    {k.uri && <div>URI: {k.uri}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Variants Table (click inspect to drill down into a sub-playlist!) */}
          {activeAnalysis.variants.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-[#1F2630] bg-[#11161D]">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2630] bg-[#0D1117] text-[#94A3B8]">
                    <th className="px-4 py-2.5 font-medium">解像度</th>
                    <th className="px-4 py-2.5 font-medium text-right">ビットレート</th>
                    <th className="px-4 py-2.5 font-medium text-right">FPS</th>
                    <th className="px-4 py-2.5 font-medium">コーデック</th>
                    <th className="px-4 py-2.5 font-medium">ストリームURL</th>
                    <th className="px-4 py-2.5 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2630]">
                  {activeAnalysis.variants.map((v, i) => (
                    <tr key={`${v.url}_${i}`} className="hover:bg-[#171D26]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-[#F1F5F9]">
                        {v.resolution || '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-[#E2E8F0]">
                        {formatBitrate(v.bandwidth)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-[#94A3B8]">
                        {v.frameRate ? v.frameRate.toFixed(2) : '-'}
                      </td>
                      <td className="max-w-[180px] truncate px-4 py-3 font-mono text-[#94A3B8]" title={v.codecs}>
                        {v.codecs || '-'}
                      </td>
                      <td className="max-w-[260px] truncate px-4 py-3 font-mono text-[#CBD5E1]" title={v.url}>
                        {v.url}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setUrlInput(v.url);
                              setMode('browser');
                              runBrowserProbe(v.url);
                            }}
                            className="rounded bg-[#00D67D]/15 px-2.5 py-1 text-[11px] font-medium text-[#00D67D] hover:bg-[#00D67D]/25 cursor-pointer"
                          >
                            中身を見る
                          </button>
                          <button
                            type="button"
                            onClick={() => onCopy(v.url, `${v.resolution || 'Variant'} URL`)}
                            className="inline-flex items-center gap-1 rounded border border-[#2E3744] bg-[#0B0F14] px-2.5 py-1 text-[11px] text-[#F1F5F9] hover:border-[#00D67D]/60 hover:text-[#00D67D] cursor-pointer"
                          >
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            URL
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Audio tracks if present */}
          {activeAnalysis.audioTracks.length > 0 && (
            <div className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4">
              <h2 className="mb-3 text-sm font-semibold text-[#F1F5F9]">音声トラック</h2>
              <div className="divide-y divide-[#1F2630] text-xs">
                {activeAnalysis.audioTracks.map((a, i) => (
                  <div key={`${a.groupId}_${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-[#F1F5F9]">
                      {a.name} {a.language ? `(${a.language})` : ''}
                    </span>
                    <span className="font-mono text-[#64748B]">
                      {a.groupId} {a.isDefault ? '· デフォルト' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sample Media Segments */}
          {activeAnalysis.sampleSegments.length > 0 && (
            <div className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4">
              <h2 className="mb-3 text-sm font-semibold text-[#F1F5F9]">
                セグメント一覧（先頭{activeAnalysis.sampleSegments.length}件 / 全{activeAnalysis.segmentCount}件）
              </h2>
              <div className="divide-y divide-[#1F2630] font-mono text-xs">
                {activeAnalysis.sampleSegments.map((seg, i) => (
                  <div key={`${seg.uri}_${i}`} className="flex items-center justify-between gap-4 py-2">
                    <span className="truncate text-[#CBD5E1]" title={seg.uri}>
                      {seg.uri}
                    </span>
                    <span className="shrink-0 tabular-nums text-[#64748B]">
                      {seg.duration.toFixed(2)}s
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Raw Manifest Preview */}
      {rawManifest && (
        <details className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4">
          <summary className="cursor-pointer text-xs font-medium text-[#CBD5E1]">
            生マニフェスト（M3U8）を表示
          </summary>
          <pre className="mt-3 max-h-72 overflow-auto rounded bg-[#0B0F14] p-3 font-mono text-[11px] leading-relaxed text-[#94A3B8] whitespace-pre-wrap break-all">
            {rawManifest.slice(0, 8000)}
          </pre>
        </details>
      )}
    </div>
  );
}
