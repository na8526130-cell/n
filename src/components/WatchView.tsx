import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Search,
  Star,
  Terminal,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildCliCommands,
  CATEGORY_LABELS,
  formatCompactNumber,
  formatDurationRange,
  formatRemainingMinutes,
  formatTimestampJst,
  getSlotProgress,
  isValidHttpsUrl,
} from '../shared/abemaParser';
import type { AbemaSlot, ChannelCategory } from '../shared/types';
import { HlsPlayer } from './HlsPlayer';
import { ThumbnailImage } from './ThumbnailImage';

interface WatchViewProps {
  slots: AbemaSlot[];
  activeSlot: AbemaSlot | null;
  favorites: string[];
  workerBaseUrl?: string;
  onToggleFavorite: (channelId: string) => void;
  onSelectSlot: (slot: AbemaSlot) => void;
  onCopy: (text: string, label: string) => void;
  onOpenAnalyzer: (url: string) => void;
}

type CliTool = 'ytdlp' | 'ffmpeg' | 'streamlink';

export function WatchView({
  slots,
  activeSlot,
  favorites,
  workerBaseUrl,
  onToggleFavorite,
  onSelectSlot,
  onCopy,
  onOpenAnalyzer,
}: WatchViewProps) {
  const [channelQuery, setChannelQuery] = useState('');
  const [railCategory, setRailCategory] = useState<ChannelCategory | 'fav'>('all');
  const [activeTool, setActiveTool] = useState<CliTool>('ytdlp');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const nowSec = Math.floor(Date.now() / 1000);
  const current = activeSlot ?? slots[0] ?? null;

  const filteredRailSlots = useMemo(() => {
    const q = channelQuery.trim().toLowerCase();
    return slots.filter((s) => {
      if (railCategory === 'fav' && !favorites.includes(s.channelId)) return false;
      if (railCategory !== 'all' && railCategory !== 'fav' && s.category !== railCategory) {
        return false;
      }
      if (q) {
        const hay = `${s.channelName} ${s.channelId} ${s.title}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [slots, railCategory, favorites, channelQuery]);

  const relatedSlots = useMemo(() => {
    if (!current) return [];
    return slots
      .filter((s) => s.id !== current.id && s.category === current.category)
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, 6);
  }, [slots, current]);

  const handleCopy = (value: string, key: string, label: string) => {
    onCopy(value, label);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  if (!current) {
    return (
      <div className="rounded-lg border border-[#1F2630] bg-[#11161D] px-6 py-16 text-center text-sm text-[#94A3B8]">
        現在配信中のチャンネルを読み込んでいます...
      </div>
    );
  }

  const isFav = favorites.includes(current.channelId);
  const progress = getSlotProgress(current.startAt, current.endAt, nowSec);
  const remaining = formatRemainingMinutes(current.endAt, nowSec);

  const commands = buildCliCommands({
    abemaUrl: current.abemaUrl,
    hlsUrl: current.playback.hls,
    outputName: `${current.channelId}_${current.id}`,
  });

  const streamRows = [
    { key: 'hls', label: 'HLS (M3U8)', url: current.playback.hls },
    { key: 'hlsPreview', label: 'HLS Preview', url: current.playback.hlsPreview },
    { key: 'dash', label: 'DASH (MPD)', url: current.playback.dash },
    { key: 'yospaceHlsFPS', label: 'Yospace HLS (FPS)', url: current.playback.yospaceHlsFPS },
    { key: 'yospaceDash', label: 'Yospace DASH', url: current.playback.yospaceDash },
  ].filter((r): r is { key: string; label: string; url: string } => Boolean(r.url));

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(current, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `abema_${current.channelId}_${current.id}.json`;
    a.click();
    URL.revokeObjectURL(objUrl);
    onCopy('JSONメタデータ', 'JSONを書き出しました');
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Main Watch Column */}
      <div className="space-y-6 lg:col-span-8">
        {/* Player Stage */}
        {current.playback.hls ? (
          <HlsPlayer
            url={current.playback.hls}
            previewUrl={current.playback.hlsPreview}
            abemaUrl={current.abemaUrl}
            thumbnailUrl={current.thumbnailUrl}
            channelName={current.channelName}
            title={current.title}
            workerBaseUrl={workerBaseUrl}
            onInspectUrl={onOpenAnalyzer}
            onCopy={onCopy}
          />
        ) : (
          <div className="overflow-hidden rounded-md border border-[#1F2630]">
            <ThumbnailImage
              src={current.thumbnailUrl}
              alt={current.title}
              channelName={current.channelName}
              className="aspect-video w-full"
            />
          </div>
        )}

        {/* Program Info & Live Progress */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
                <span className="font-medium text-[#CBD5E1]">{current.channelName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatDurationRange(current.startAt, current.endAt)}
                </span>
                {remaining && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{remaining}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className={current.regionPolicyLinear === 0 ? 'text-[#00D67D]' : ''}>
                  {current.regionPolicyLinear === 0 ? '海外視聴可' : '国内限定'}
                </span>
              </div>
              <h1 className="font-display text-xl font-bold leading-snug text-[#F1F5F9] sm:text-2xl">
                {current.title}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onToggleFavorite(current.channelId)}
                aria-label={isFav ? 'お気に入り解除' : 'お気に入り登録'}
                className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isFav
                    ? 'border-[#00D67D]/50 bg-[#00D67D]/10 text-[#00D67D]'
                    : 'border-[#1F2630] bg-[#11161D] text-[#CBD5E1] hover:border-[#2E3744]'
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
                {isFav ? 'お気に入り済' : 'お気に入り'}
              </button>

              {isValidHttpsUrl(current.abemaUrl) && (
                <a
                  href={current.abemaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#00D67D] px-3 text-xs font-semibold text-[#041A10] transition-colors hover:bg-[#00BF6F] whitespace-nowrap"
                >
                  ABEMAで視聴
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          {/* Live progress bar */}
          <div className="space-y-1.5">
            <div className="h-1 w-full overflow-hidden rounded-full bg-[#1F2630]">
              <div
                className="h-full bg-[#00D67D] transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] font-mono tabular-nums">
              <span>
                視聴 {formatCompactNumber(current.viewCount)} · コメント {formatCompactNumber(current.commentCount)}
              </span>
              {current.timeshiftFreeEndAt ? (
                <span>無料見逃し期限: {formatTimestampJst(current.timeshiftFreeEndAt)}</span>
              ) : (
                <span>ID: {current.id}</span>
              )}
            </div>
          </div>

          {/* Synopsis / Cast */}
          {(current.highlight || current.content || current.casts.length > 0) && (
            <div className="space-y-2 border-t border-[#1F2630] pt-4 text-xs leading-relaxed">
              {current.highlight && (
                <p className="font-medium text-[#E2E8F0]">{current.highlight}</p>
              )}
              {current.content && (
                <p className="text-[#94A3B8] whitespace-pre-line">{current.content}</p>
              )}
              {current.casts.length > 0 && (
                <p className="text-[#94A3B8]">
                  <span className="font-medium text-[#CBD5E1]">出演: </span>
                  {current.casts.join(' / ')}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Extracted Stream URLs */}
        <section className="space-y-3 border-t border-[#1F2630] pt-5" aria-label="抽出ストリームURL">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">抽出ストリームURL</h2>
            <div className="flex items-center gap-2">
              {current.playback.hls && (
                <button
                  type="button"
                  onClick={() => onOpenAnalyzer(current.playback.hls!)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#11161D] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-[#00D67D]/60 whitespace-nowrap cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  M3U8解析
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#11161D] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#171D26] whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                JSON
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#1F2630] rounded-md border border-[#1F2630] bg-[#11161D]">
            {streamRows.map((row) => (
              <div
                key={row.key}
                className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium text-[#94A3B8]">{row.label}</div>
                  <div className="mt-0.5 truncate font-mono text-xs text-[#E2E8F0]" title={row.url}>
                    {row.url}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(row.url, row.key, `${row.label} URL`)}
                  className="inline-flex items-center justify-center gap-1.5 self-start rounded border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] sm:self-center shrink-0 cursor-pointer"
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
        </section>

        {/* CLI Commands */}
        <section className="space-y-3" aria-label="CLI抽出コマンド">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <Terminal className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
              CLIコマンド
            </h2>
            <div className="flex items-center gap-1 rounded-md border border-[#1F2630] bg-[#11161D] p-0.5">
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

          <div className="relative rounded-md border border-[#1F2630] bg-[#11161D] p-3.5 pr-20">
            <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[#E2E8F0] whitespace-pre-wrap break-all">
              {commands[activeTool]}
            </pre>
            <button
              type="button"
              onClick={() => handleCopy(commands[activeTool], `cli_${activeTool}`, `${activeTool} コマンド`)}
              className="absolute right-3 top-3 inline-flex items-center gap-1 rounded border border-[#2E3744] bg-[#171D26] px-2.5 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] cursor-pointer"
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

        {/* Related Live Shows */}
        {relatedSlots.length > 0 && (
          <section className="space-y-3 border-t border-[#1F2630] pt-5">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              同じジャンル（{CATEGORY_LABELS[current.category]}）で放送中
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              {relatedSlots.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => {
                    onSelectSlot(slot);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="group overflow-hidden rounded-md border border-[#1F2630] bg-[#11161D] text-left transition-colors hover:border-[#2E3744] cursor-pointer"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#0B0F14]">
                    <ThumbnailImage
                      src={slot.thumbnailUrl}
                      alt={slot.title}
                      channelName={slot.channelName}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-0.5 bg-black/40">
                      <div
                        className="h-full bg-[#00D67D]"
                        style={{ width: `${getSlotProgress(slot.startAt, slot.endAt, nowSec)}%` }}
                      />
                    </div>
                  </div>
                  <div className="p-2.5 space-y-1">
                    <div className="truncate text-[11px] text-[#94A3B8]">{slot.channelName}</div>
                    <div className="line-clamp-2 text-xs font-medium text-[#F1F5F9]">{slot.title}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Right Rail: Fast Channel Zapper */}
      <aside
        aria-label="チャンネル一覧"
        className="rounded-lg border border-[#1F2630] bg-[#11161D] lg:col-span-4 lg:sticky lg:top-20"
      >
        <div className="space-y-2.5 border-b border-[#1F2630] p-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">チャンネル切替</h2>
            <span className="font-mono text-xs tabular-nums text-[#64748B]">
              {filteredRailSlots.length} ch
            </span>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={channelQuery}
              onChange={(e) => setChannelQuery(e.target.value)}
              placeholder="チャンネル・番組を検索..."
              aria-label="チャンネル絞り込み"
              className="h-8 w-full rounded border border-[#1F2630] bg-[#0B0F14] pl-8 pr-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#00D67D] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[11px]">
            {(
              [
                { id: 'all', label: 'すべて' },
                { id: 'fav', label: `★ ${favorites.length}` },
                { id: 'anime', label: 'アニメ' },
                { id: 'news', label: 'ニュース' },
                { id: 'drama', label: 'ドラマ' },
                { id: 'variety', label: 'バラエティ' },
                { id: 'sports', label: 'スポーツ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRailCategory(tab.id)}
                className={`rounded px-2 py-1 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  railCategory === tab.id
                    ? 'bg-[#00D67D]/15 text-[#00D67D]'
                    : 'text-[#94A3B8] hover:bg-[#171D26] hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <ul className="max-h-[600px] divide-y divide-[#1F2630] overflow-y-auto">
          {filteredRailSlots.length === 0 ? (
            <li className="px-4 py-8 text-center text-xs text-[#64748B]">
              {railCategory === 'fav'
                ? 'お気に入り登録されたチャンネルはありません'
                : '該当するチャンネルが見つかりません'}
            </li>
          ) : (
            filteredRailSlots.map((slot) => {
              const selected = slot.id === current.id;
              const fav = favorites.includes(slot.channelId);
              const pct = getSlotProgress(slot.startAt, slot.endAt, nowSec);
              return (
                <li key={slot.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSlot(slot);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`flex w-full items-center gap-3 p-2.5 text-left transition-colors cursor-pointer ${
                      selected ? 'bg-[#00D67D]/10' : 'hover:bg-[#171D26]'
                    }`}
                  >
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded bg-[#0B0F14]">
                      <ThumbnailImage
                        src={slot.thumbnailUrl}
                        alt={slot.title}
                        channelName={slot.channelName}
                        className="h-full w-full"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-black/50">
                        <div className="h-full bg-[#00D67D]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span
                          className={`truncate font-medium ${
                            selected ? 'text-[#00D67D]' : 'text-[#CBD5E1]'
                          }`}
                        >
                          {slot.channelName}
                        </span>
                        {fav && (
                          <Star
                            className="h-3 w-3 shrink-0 fill-[#00D67D] text-[#00D67D]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="line-clamp-2 text-xs leading-snug text-[#F1F5F9]">
                        {slot.title}
                      </div>
                      <div className="font-mono text-[10px] tabular-nums text-[#64748B]">
                        {formatDurationRange(slot.startAt, slot.endAt)} · 視聴{' '}
                        {formatCompactNumber(slot.viewCount)}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </aside>
    </div>
  );
}
