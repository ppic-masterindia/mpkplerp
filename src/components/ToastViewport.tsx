import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, X } from 'lucide-react';

export type ToastKind = 'success' | 'info' | 'warning' | 'error';

export interface ToastMessage {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
}

type ToastListener = (toast: ToastMessage) => void;

const listeners = new Set<ToastListener>();
const pendingQueue: ToastMessage[] = [];

export function emitToast(kind: ToastKind, title: string, detail?: string): void {
  const toast: ToastMessage = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    title,
    detail,
  };
  if (listeners.size === 0) {
    pendingQueue.push(toast);
    if (pendingQueue.length > 6) pendingQueue.shift();
    return;
  }
  listeners.forEach((fn) => fn(toast));
}

export const ToastViewport: React.FC = React.memo(() => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const timers = new Map<string, number>();

    const enqueue = (toast: ToastMessage) => {
      setToasts((prev) => {
        const next = [...prev, toast];
        return next.length > 5 ? next.slice(next.length - 5) : next;
      });
      const timerId = window.setTimeout(() => {
        timers.delete(toast.id);
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 4200);
      timers.set(toast.id, timerId);
    };

    listeners.add(enqueue);
    if (pendingQueue.length > 0) {
      const queued = pendingQueue.splice(0, pendingQueue.length);
      queued.forEach(enqueue);
    }

    return () => {
      listeners.delete(enqueue);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto bg-[#00144A] text-white border border-sky-400/25 rounded-xl px-4 py-3 shadow-[0_12px_32px_rgba(0,20,74,0.28)] flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            {toast.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : toast.kind === 'warning' || toast.kind === 'error' ? (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  toast.kind === 'error' ? 'text-rose-400' : 'text-amber-400'
                }`}
              />
            ) : (
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="text-xs font-display font-semibold">{toast.title}</div>
              {toast.detail && (
                <div className="text-[11px] text-sky-100/80 mt-0.5">{toast.detail}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
            className="text-slate-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
});

ToastViewport.displayName = 'ToastViewport';
