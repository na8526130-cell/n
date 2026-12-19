import { Check, X } from 'lucide-react';

interface ToastProps {
  message: string | null;
  onDismiss: () => void;
}

export function Toast({ message, onDismiss }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-md border border-[#2E3744] bg-[#171D26] px-4 py-3 text-sm text-[#F1F5F9] shadow-lg"
    >
      <Check className="h-4 w-4 text-[#00D67D] shrink-0" aria-hidden="true" />
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="通知を閉じる"
        className="ml-1 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
