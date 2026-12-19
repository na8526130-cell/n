import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  formatCompactNumber,
  formatDurationRange,
  formatTimestampJst,
  isValidHttpsUrl,
} from '../shared/abemaParser';
import type { ExtractedStreamItem } from '../shared/types';
import { HlsPlayer } from './HlsPlayer';
import { ThumbnailImage } from './ThumbnailImage';

interface StreamInspectorProps {
  item: ExtractedStreamItem;
  workerBaseUrl?: string;
  onClose?: () => void;
  onCopy: (text: string, label: string) => void;
  onOpenAnalyzer: (url: string) => void;
  isModal?: boolean;
}

type CliTool = 'ytdlp' | 'ffmpeg' | 'streamlink';

export function StreamInspector({
  item,
  workerBaseUrl,
  onClose,
  onCopy,
  onOpenAnalyzer,
  isModal = false,
}: StreamInspectorProps) {
  const [activeTool, setActiveTool] = useState<CliTool>('ytdlp');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (value: string, key: string, label: string) => {
    onCopy(value, label);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(item, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    const safeName = (item.channelId || item.programId || item.slotId || item.id).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    a.download = `abema_${safeName}.json`;
    a.click();
    URL.revokeObjectURL(objUrl);
    onCopy('JSONメタデータ', 'JSONを書き出しました');
  };

  const streamRows = [
    { key: 'hls', label: 'HLS (M3U8)', url: item.playback.hls },
    { key: 'hlsPreview', label: 'HLS Preview', url: item.playback.hlsPreview },
    { key: 'dash', label: 'DASH (MPD)', url: item.playback.dash },
    { key: 'yospaceHlsFPS', label: 'Yospace HLS (FPS)', url: item.playback.yospaceHlsFPS },
    { key: 'yospaceDash', label: 'Yospace DASH', url: item.playback.yospaceDash },
  ].filter((r): r is { key: string; label: string; url: string } => Boolean(r.url));

  const cliCommand = item.commands[activeTool];

  const inner = (
    <div className="flex flex-col gap-6">
      {/* Header row */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
            <span>{item.channelName || item.subtitle || item.kind}</span>
            {item.startAt && item.endAt ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatDurationRange(item.startAt, item.endAt)}
                </span>
              </>
            ) : null}
            {item.regionPolicy === 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#00D67D]">海外視聴可</span>
              </>
            ) : item.regionPolicy === 1 ? (
              <>
                <span aria-hidden="true">·</span>
                <span>国内限定</span>
              </>
            ) : null}
          </div>
          <h2 className="mt-1.5 font-display text-xl font-bold leading-snug text-[#F1F5F9]">
            {item.title}
          </h2>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-md border border-[#1F2630] bg-[#11161D] p-2 text-[#94A3B8] transition-colors hover:border-[#2E3744] hover:text-[#F1F5F9] shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Preview player or thumbnail */}
      {item.playback.hls ? (
        <HlsPlayer
          url={item.playback.hls}
          previewUrl={item.playback.hlsPreview}
          abemaUrl={item.abemaUrl}
          thumbnailUrl={item.thumbnailUrl}
          channelName={item.channelName}
          title={item.title}
          workerBaseUrl={workerBaseUrl}
          onInspectUrl={onOpenAnalyzer}
          onCopy={onCopy}
        />
      ) : (
        <div className="overflow-hidden rounded-md border border-[#1F2630]">
          <ThumbnailImage
            src={item.thumbnailUrl}
            alt={item.title}
            channelName={item.channelName}
            className="aspect-video w-full"
          />
        </div>
      )}

      {/* Optional note (e.g., VOD token notice) */}
      {item.note && (
        <p className="rounded-md border border-[#2E3744] bg-[#11161D] px-4 py-3 text-xs leading-relaxed text-[#CBD5E1]">
          {item.note}
        </p>
      )}

      {/* Key metadata grid (single-elevation, hairline separated) */}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-[#1F2630] py-4 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-[#64748B]">チャンネルID</dt>
          <dd className="mt-0.5 truncate font-mono text-[#E2E8F0]">
            {item.channelId || '-'}
          </dd>
        </div>
        <div>
          <dt className="text-[#64748B]">放送枠 / エピソードID</dt>
          <dd className="mt-0.5 truncate font-mono text-[#E2E8F0]">
            {item.slotId || item.programId || item.seriesId || '-'}
          </dd>
        </div>
        <div>
          <dt className="text-[#64748B]">視聴 / コメント</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#E2E8F0]">
            {item.viewCount !== undefined
              ? `${formatCompactNumber(item.viewCount)} / ${formatCompactNumber(item.commentCount)}`
              : '-'}
          </dd>
        </div>
        <div>
          <dt className="text-[#64748B]">無料見逃し期限</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#E2E8F0]">
            {item.timeshiftFreeEndAt ? formatTimestampJst(item.timeshiftFreeEndAt) : '-'}
          </dd>
        </div>
      </dl>

      {/* Extracted stream URLs */}
      <section aria-label="抽出されたストリームURL">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">抽出ストリームURL</h3>
          <div className="flex items-center gap-2">
            {item.playback.hls && (
              <button
                type="button"
                onClick={() => onOpenAnalyzer(item.playback.hls!)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#00D67D]/60 hover:text-[#F1F5F9] whitespace-nowrap cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                M3U8解析
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:bg-[#1E2631] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              JSON
            </button>
          </div>
        </div>

        {streamRows.length > 0 ? (
          <div className="divide-y divide-[#1F2630] rounded-md border border-[#1F2630] bg-[#0B0F14]">
            {streamRows.map((row) => (
              <div
                key={row.key}
                className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[#94A3B8]">{row.label}</div>
                  <div className="mt-0.5 truncate font-mono text-xs text-[#E2E8F0]" title={row.url}>
                    {row.url}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(row.url, row.key, `${row.label} URL`)}
                  className="inline-flex items-center justify-center gap-1.5 self-start rounded border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] transition-colors hover:bg-[#222B38] sm:self-center shrink-0 cursor-pointer"
                >
                  {copiedKey === row.key ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#00D67D]" aria-hidden="true" />
                      完了
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      コピー
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-md border border-[#1F2630] bg-[#0B0F14] px-4 py-4 text-xs text-[#94A3B8]">
            直接ストリームURLは取得されていません。下記のCLIコマンドを使ってABEMAページURLから抽出できます。
          </div>
        )}
      </section>

      {/* CLI Command Generator */}
      <section aria-label="CLI抽出コマンド">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <Terminal className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
            CLIコマンド
          </h3>
          <div className="flex items-center gap-1 rounded-md border border-[#1F2630] bg-[#0B0F14] p-0.5">
            {(
              [
                { id: 'ytdlp', label: 'yt-dlp' },
                { id: 'ffmpeg', label: 'ffmpeg' },
                { id: 'streamlink', label: 'streamlink' },
              ] as const
            ).map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
                className={`rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activeTool === tool.id
                    ? 'bg-[#1E2631] text-[#00D67D]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {tool.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative rounded-md border border-[#1F2630] bg-[#0B0F14] p-3.5 pr-24">
          <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[#E2E8F0] whitespace-pre-wrap break-all">
            {cliCommand}
          </pre>
          <button
            type="button"
            onClick={() => handleCopy(cliCommand, `cli_${activeTool}`, `${activeTool} コマンド`)}
            className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded border border-[#2E3744] bg-[#171D26] px-2.5 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] cursor-pointer"
          >
            {copiedKey === `cli_${activeTool}` ? (
              <Check className="h-3.5 w-3.5 text-[#00D67D]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            コピー
          </button>
        </div>
      </section>

      {/* Program details / cast */}
      {(item.highlight || item.content || (item.casts && item.casts.length > 0)) && (
        <section className="space-y-3 border-t border-[#1F2630] pt-4 text-xs leading-relaxed">
          {item.highlight && <p className="font-medium text-[#E2E8F0]">{item.highlight}</p>}
          {item.content && <p className="text-[#94A3B8] whitespace-pre-line">{item.content}</p>}
          {item.casts && item.casts.length > 0 && (
            <div className="text-[#94A3B8]">
              <span className="font-medium text-[#CBD5E1]">出演: </span>
              <span>{item.casts.join(' / ')}</span>
            </div>
          )}
          {item.copyrights && item.copyrights.length > 0 && (
            <div className="text-[#64748B]">{item.copyrights.join(' ')}</div>
          )}
        </section>
      )}

      {/* Footer external link */}
      {isValidHttpsUrl(item.abemaUrl) && (
        <div className="flex items-center justify-end gap-3 border-t border-[#1F2630] pt-4">
          <a
            href={item.abemaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:bg-[#222B38]"
          >
            ABEMA公式ページを開く
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );

  if (!isModal) {
    return (
      <div className="rounded-lg border border-[#1F2630] bg-[#11161D] p-5 sm:p-6">
        {inner}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="ストリーム詳細と抽出"
    >
      <div
        className="h-full w-full max-w-2xl overflow-y-auto border-l border-[#1F2630] bg-[#11161D] p-5 sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        {inner}
      </div>
    </div>
  );
}
