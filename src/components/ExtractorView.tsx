import { ArrowRight, Clock, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { AbemaChannel, ExtractedStreamItem } from '../shared/types';
import { StreamInspector } from './StreamInspector';

interface ExtractorViewProps {
  sampleChannels: AbemaChannel[];
  history: ExtractedStreamItem[];
  workerBaseUrl?: string;
  onClearHistory: () => void;
  onExtract: (input: string) => Promise<ExtractedStreamItem | null>;
  extracting: boolean;
  extractError: string | null;
  currentItem: ExtractedStreamItem | null;
  onSelectHistoryItem: (item: ExtractedStreamItem) => void;
  onCopy: (text: string, label: string) => void;
  onOpenAnalyzer: (url: string) => void;
}

export function ExtractorView({
  sampleChannels,
  history,
  workerBaseUrl,
  onClearHistory,
  onExtract,
  extracting,
  extractError,
  currentItem,
  onSelectHistoryItem,
  onCopy,
  onOpenAnalyzer,
}: ExtractorViewProps) {
  const [input, setInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    await onExtract(input.trim());
  };

  const quickSamples = sampleChannels.slice(0, 5);

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
            ストリームURL抽出
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            ABEMAのURL（番組・放送枠・チャンネル・エピソード・シリーズ）、ID、またはM3U8 URLを入力して配信リンクとコマンドを抽出します。
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="例: https://abema.tv/now-on-air/abema-anime / abema-news / スロットID / エピソードID"
            aria-label="ABEMA URLまたはID"
            className="h-12 flex-1 rounded-md border border-[#1F2630] bg-[#11161D] px-4 font-mono text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#00D67D] focus:outline-none"
          />
          <button
            type="submit"
            disabled={extracting || !input.trim()}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-[#00D67D] px-6 text-sm font-semibold text-[#041A10] transition-colors hover:bg-[#00BF6F] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {extracting ? '抽出中...' : '抽出する'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        {/* Quick samples from live channels */}
        {quickSamples.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
            <span>クイック入力:</span>
            {quickSamples.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setInput(ch.abemaUrl);
                  onExtract(ch.abemaUrl);
                }}
                className="rounded border border-[#1F2630] bg-[#11161D] px-2.5 py-1 text-[#CBD5E1] transition-colors hover:border-[#2E3744] hover:text-[#00D67D] whitespace-nowrap cursor-pointer"
              >
                {ch.name}
              </button>
            ))}
          </div>
        )}

        {extractError && (
          <div className="rounded-md border border-red-900/60 bg-red-950/30 px-4 py-3 text-xs text-red-200">
            {extractError}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Main Extracted Result */}
        <div className="lg:col-span-8">
          {currentItem ? (
            <StreamInspector
              item={currentItem}
              workerBaseUrl={workerBaseUrl}
              onCopy={onCopy}
              onOpenAnalyzer={onOpenAnalyzer}
            />
          ) : (
            <div className="rounded-lg border border-[#1F2630] bg-[#11161D] px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#E2E8F0]">
                抽出するABEMAのURLまたはIDを入力してください
              </p>
              <div className="mx-auto mt-5 max-w-lg space-y-1.5 text-left font-mono text-xs text-[#64748B]">
                <div>https://abema.tv/now-on-air/abema-anime</div>
                <div>https://abema.tv/channels/abema-news/slots/XXXXXXXXXXXXXX</div>
                <div>https://abema.tv/video/episode/26-149_s1_p1</div>
                <div>https://abema.tv/video/title/26-149</div>
              </div>
            </div>
          )}
        </div>

        {/* Extraction History Sidebar */}
        <aside className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F1F5F9]">
              <Clock className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              抽出履歴
            </h2>
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-red-300 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                消去
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B]">
              抽出した履歴がここに保存されます
            </p>
          ) : (
            <ul className="divide-y divide-[#1F2630]">
              {history.map((h) => {
                const isSelected = currentItem?.id === h.id && currentItem?.extractedAt === h.extractedAt;
                return (
                  <li key={`${h.id}_${h.extractedAt}`}>
                    <button
                      type="button"
                      onClick={() => onSelectHistoryItem(h)}
                      className={`w-full py-2.5 text-left transition-colors cursor-pointer ${
                        isSelected ? 'text-[#00D67D]' : 'hover:text-white'
                      }`}
                    >
                      <div className="truncate text-xs font-medium text-[#F1F5F9]">
                        {h.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-[#64748B]">
                        <span className="truncate">{h.channelName || h.kind}</span>
                        {h.playback.hls && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">HLS</span>
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
