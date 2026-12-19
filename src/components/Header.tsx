import { Download } from 'lucide-react';

export type ActiveTab = 'search' | 'watch' | 'extract' | 'analyzer' | 'worker';

interface HeaderProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  onExportM3u: () => void;
  workerEnabled?: boolean;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; shortLabel: string }> = [
  { id: 'search', label: 'ホーム', shortLabel: 'ホーム' },
  { id: 'watch', label: 'ウォッチ', shortLabel: '視聴' },
  { id: 'extract', label: '抽出', shortLabel: '抽出' },
  { id: 'analyzer', label: 'M3U8解析', shortLabel: '解析' },
  { id: 'worker', label: 'Worker設定', shortLabel: 'Worker' },
];

export function Header({
  activeTab,
  onChangeTab,
  onExportM3u,
  workerEnabled = false,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-[#1F2630] bg-[#090C10]/95 backdrop-blur-md sm:h-16">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-8 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onChangeTab('search')}
          className="font-display text-sm font-bold tracking-tight text-[#F1F5F9] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D67D] rounded-sm whitespace-nowrap shrink-0 cursor-pointer sm:text-lg"
        >
          <span className="sm:hidden">ABEMA</span>
          <span className="hidden sm:inline">ABEMA Stream</span>
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav
          aria-label="メインナビゲーション"
          className="flex items-center gap-2.5 text-[11px] font-medium sm:gap-6 sm:text-sm"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D67D] rounded-sm ${
                  isActive
                    ? 'text-[#F1F5F9]'
                    : item.id === 'worker' && workerEnabled
                      ? 'text-[#00D67D]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[14px] h-[2px] bg-[#00D67D] sm:-bottom-[17px]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <button
          type="button"
          onClick={onExportM3u}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#00D67D] px-2.5 py-1.5 text-xs font-semibold text-[#041A10] transition-colors hover:bg-[#00BF6F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D67D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090C10] whitespace-nowrap shrink-0 cursor-pointer sm:px-3.5 sm:py-2"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">M3U書き出し</span>
          <span className="sm:hidden">M3U</span>
        </button>
      </div>
    </header>
  );
}
