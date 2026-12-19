import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
} from 'lucide-react';
import { useState } from 'react';
import workerScript from '../../cloudflare-worker/worker.js?raw';
import wranglerToml from '../../cloudflare-worker/wrangler.toml?raw';
import {
  normalizeWorkerBaseUrl,
  type WorkerConfig,
} from '../shared/workerConfig';

interface WorkerSettingsProps {
  config: WorkerConfig;
  onSaveConfig: (next: WorkerConfig) => void;
  onCopy: (text: string, label: string) => void;
}

interface HealthResult {
  ok: boolean;
  colo?: string;
  country?: string;
  message: string;
}

export function WorkerSettings({
  config,
  onSaveConfig,
  onCopy,
}: WorkerSettingsProps) {
  const [urlInput, setUrlInput] = useState(config.baseUrl);
  const [enabled, setEnabled] = useState(config.enabled);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<HealthResult | null>(null);
  const [copiedCode, setCopiedCode] = useState<'js' | 'toml' | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setEnabled(false);
      onSaveConfig({ enabled: false, baseUrl: '' });
      setHealth(null);
      return;
    }
    const normalized = normalizeWorkerBaseUrl(trimmed);
    if (!normalized) {
      setValidationError(
        '有効な HTTPS の Worker URL を入力してください（例: https://abema-relay.example.workers.dev）。'
      );
      return;
    }
    setUrlInput(normalized);
    onSaveConfig({ enabled, baseUrl: normalized });
  };

  const handleToggleEnabled = () => {
    const trimmed = urlInput.trim();
    const normalized = normalizeWorkerBaseUrl(trimmed);
    if (!enabled && !normalized) {
      setValidationError('有効化する前に正しい HTTPS の Worker URL を入力してください。');
      return;
    }
    const nextEnabled = !enabled;
    setEnabled(nextEnabled);
    setValidationError(null);
    onSaveConfig({ enabled: nextEnabled, baseUrl: normalized || '' });
  };

  const handleTestConnection = async () => {
    setValidationError(null);
    setHealth(null);
    const normalized = normalizeWorkerBaseUrl(urlInput);
    if (!normalized) {
      setValidationError('テストする前に有効な HTTPS の Worker URL を入力してください。');
      return;
    }
    setTesting(true);
    try {
      const res = await fetch(`${normalized}/health`, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) {
        setHealth({
          ok: false,
          message: `応答エラー（HTTP ${res.status}）。worker.js が正しくデプロイされているか確認してください。`,
        });
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        colo?: string;
        country?: string;
      };
      if (!data.ok) {
        setHealth({
          ok: false,
          message: 'Worker の /health 応答形式が想定と異なります。',
        });
        return;
      }
      setUrlInput(normalized);
      setHealth({
        ok: true,
        colo: data.colo,
        country: data.country,
        message:
          data.country === 'JP'
            ? `接続成功 — 日本エッジ（${data.colo || 'JP'}）経由で応答しています。`
            : `接続成功 — エッジ: ${data.colo || '不明'} (${data.country || '不明'})。`,
      });
    } catch {
      setHealth({
        ok: false,
        message:
          '接続に失敗しました。URLの誤り、CORS設定（ALLOWED_ORIGIN）、または未デプロイの可能性があります。',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopyFile = (kind: 'js' | 'toml') => {
    const content = kind === 'js' ? workerScript : wranglerToml;
    const label = kind === 'js' ? 'worker.js' : 'wrangler.toml';
    onCopy(content, label);
    setCopiedCode(kind);
    window.setTimeout(() => {
      setCopiedCode((prev) => (prev === kind ? null : prev));
    }, 1500);
  };

  const handleDownloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(objUrl);
    onCopy(filename, `${filename} を保存しました`);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
          Cloudflare Worker 中継設定
        </h1>
        <p className="text-sm text-[#94A3B8]">
          ご自身の Cloudflare アカウントにデプロイした Worker URL を登録すると、M3U8 解析や再生テストをその Worker 経由で実行できます（設定はこのブラウザのみに保存されます）。
        </p>
      </section>

      {/* Worker Connection Form */}
      <section className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">Worker エンドポイント</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              現在:{' '}
              <span className={config.enabled && config.baseUrl ? 'text-[#00D67D]' : 'text-[#CBD5E1]'}>
                {config.enabled && config.baseUrl ? `有効 (${config.baseUrl})` : '無効（直接接続）'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleToggleEnabled}
            className={`rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              enabled
                ? 'border-[#00D67D]/50 bg-[#00D67D]/15 text-[#00D67D]'
                : 'border-[#2E3744] bg-[#171D26] text-[#CBD5E1] hover:bg-[#222B38]'
            }`}
          >
            {enabled ? 'Worker経由: ON' : 'Worker経由: OFF'}
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://abema-stream-relay.<your-subdomain>.workers.dev"
            aria-label="Cloudflare Worker URL"
            className="h-11 flex-1 rounded-md border border-[#1F2630] bg-[#0B0F14] px-3.5 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#00D67D] focus:outline-none"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !urlInput.trim()}
              className="inline-flex h-11 items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-4 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              接続テスト
            </button>
            <button
              type="submit"
              className="h-11 rounded-md bg-[#00D67D] px-5 text-xs font-semibold text-[#041A10] hover:bg-[#00BF6F] whitespace-nowrap cursor-pointer"
            >
              保存
            </button>
          </div>
        </form>

        {validationError && (
          <div className="rounded-md border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200">
            {validationError}
          </div>
        )}

        {health && (
          <div
            className={`flex items-start gap-2.5 rounded-md border px-3.5 py-3 text-xs leading-relaxed ${
              health.ok
                ? 'border-[#00D67D]/40 bg-[#00D67D]/5 text-[#E2E8F0]'
                : 'border-amber-800/60 bg-amber-950/30 text-amber-100'
            }`}
          >
            {health.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#00D67D] shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
            )}
            <span>{health.message}</span>
          </div>
        )}
      </section>

      {/* Deploy Steps */}
      <section className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-[#F1F5F9]">セットアップ手順（約2分）</h2>
        <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed text-[#CBD5E1]">
          <li>
            Cloudflare Dashboard にログインし、<strong>Workers &amp; Pages → Create → Create Worker</strong> を開きます。
          </li>
          <li>
            Worker を作成後、<strong>Edit code</strong> を開いて下の <code className="font-mono text-[#00D67D]">worker.js</code> を全文貼り付け、<strong>Save and deploy</strong> を押します。
          </li>
          <li>
            必要に応じて <strong>Settings → Variables</strong> に <code className="font-mono text-[#00D67D]">ALLOWED_ORIGIN</code>（このアプリのURL）を設定してアクセス元を絞ります。
          </li>
          <li>
            発行された <code className="font-mono text-[#CBD5E1]">https://〜.workers.dev</code> を上の欄に貼り付けて「接続テスト」→「保存」→「ON」にします。
          </li>
        </ol>
        <p className="rounded-md border border-[#1F2630] bg-[#0B0F14] px-3.5 py-2.5 text-xs leading-relaxed text-[#94A3B8]">
          この Worker は ABEMA 関連ドメイン（HTTPS）のみを許可する構成で、オープンプロキシにはなりません。独自ライセンスキー（<code className="font-mono">abematv-license://</code>）の復号・DRM回避は行いません。
        </p>
      </section>

      {/* Copy / Download worker.js */}
      <section className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">Worker コード（worker.js）</h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              プロジェクト内の <code className="font-mono">cloudflare-worker/worker.js</code> と同じ内容です
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyFile('js')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#00D67D] px-3 py-1.5 text-xs font-semibold text-[#041A10] hover:bg-[#00BF6F] cursor-pointer"
            >
              {copiedCode === 'js' ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              コピー
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownloadFile('worker.js', workerScript, 'text/javascript;charset=utf-8')
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              worker.js
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownloadFile('wrangler.toml', wranglerToml, 'text/plain;charset=utf-8')
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              wrangler.toml
            </button>
          </div>
        </div>

        <pre className="max-h-80 overflow-auto rounded-md border border-[#1F2630] bg-[#0B0F14] p-3.5 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
          {workerScript}
        </pre>

        <details className="text-xs text-[#94A3B8]">
          <summary className="cursor-pointer font-medium text-[#CBD5E1]">
            CLI（wrangler）設定ファイル（wrangler.toml）を表示
          </summary>
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={() => handleCopyFile('toml')}
              className="inline-flex items-center gap-1 rounded border border-[#2E3744] bg-[#171D26] px-2.5 py-1 text-[11px] text-[#F1F5F9] hover:bg-[#222B38] cursor-pointer"
            >
              {copiedCode === 'toml' ? (
                <Check className="h-3 w-3 text-[#00D67D]" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              コピー
            </button>
          </div>
          <pre className="mt-2 overflow-auto rounded-md border border-[#1F2630] bg-[#0B0F14] p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
            {wranglerToml}
          </pre>
        </details>
      </section>
    </div>
  );
}
