import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastOptions {
  type?: ToastType;
  title: string;
  description?: string;
  durationMs?: number;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary' | 'info';
  isAlertOnly?: boolean;
}

interface ToastItem extends Required<Pick<ToastOptions, 'type' | 'title'>> {
  id: string;
  description?: string;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

interface FeedbackContextValue {
  toast: (options: ToastOptions) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  notify: (options: Omit<ConfirmOptions, 'isAlertOnly' | 'cancelLabel'>) => Promise<void>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export const useFeedback = (): FeedbackContextValue => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return ctx;
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({ type = 'info', title, description, durationMs = 3600 }: ToastOptions) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setPendingConfirm({ ...options, resolve });
    });
  }, []);

  const notify = useCallback(
    async (options: Omit<ConfirmOptions, 'isAlertOnly' | 'cancelLabel'>): Promise<void> => {
      await confirm({
        ...options,
        variant: options.variant || 'info',
        confirmLabel: options.confirmLabel || 'Mengerti',
        isAlertOnly: true,
      });
    },
    [confirm]
  );

  const handleCloseConfirm = useCallback(
    (accepted: boolean) => {
      if (!pendingConfirm) return;
      const resolver = pendingConfirm.resolve;
      setPendingConfirm(null);
      resolver(accepted);
    },
    [pendingConfirm]
  );

  useEffect(() => {
    if (!pendingConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleCloseConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingConfirm, handleCloseConfirm]);

  return (
    <FeedbackContext.Provider value={{ toast, confirm, notify }}>
      {children}

      {/* Non-blocking Toast Notification Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none print:hidden"
        >
          {toasts.map((item) => {
            const styleMap: Record<
              ToastType,
              { wrap: string; icon: React.ReactNode; title: string }
            > = {
              success: {
                wrap: 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-800/80 text-slate-900 dark:text-slate-100',
                icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />,
                title: 'text-emerald-900 dark:text-emerald-200',
              },
              warning: {
                wrap: 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800/80 text-slate-900 dark:text-slate-100',
                icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />,
                title: 'text-amber-900 dark:text-amber-200',
              },
              error: {
                wrap: 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800/80 text-slate-900 dark:text-slate-100',
                icon: <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />,
                title: 'text-rose-900 dark:text-rose-200',
              },
              info: {
                wrap: 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-800/80 text-slate-900 dark:text-slate-100',
                icon: <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />,
                title: 'text-slate-900 dark:text-slate-100',
              },
            };

            const s = styleMap[item.type];
            return (
              <div
                key={item.id}
                role="status"
                className={`pointer-events-auto rounded-xl border shadow-lg px-3.5 py-3 flex items-start gap-2.5 transition-all duration-200 ${s.wrap}`}
              >
                {s.icon}
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-semibold leading-snug ${s.title}`}>{item.title}</p>
                  {item.description && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  className="p-1 -m-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md transition-colors cursor-pointer"
                  aria-label="Tutup notifikasi"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Confirmation / Alert Modal */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-dialog-title"
          className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
          onClick={() => handleCloseConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="p-5 flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  pendingConfirm.variant === 'danger'
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70'
                    : pendingConfirm.variant === 'primary'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/70'
                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/70'
                }`}
              >
                {pendingConfirm.variant === 'info' ? (
                  <Info className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3
                  id="feedback-dialog-title"
                  className="text-sm font-bold text-slate-900 dark:text-white leading-snug"
                >
                  {pendingConfirm.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                  {pendingConfirm.message}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              {!pendingConfirm.isAlertOnly && (
                <button
                  type="button"
                  onClick={() => handleCloseConfirm(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  {pendingConfirm.cancelLabel || 'Batal'}
                </button>
              )}
              <button
                type="button"
                autoFocus
                onClick={() => handleCloseConfirm(true)}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-xl shadow-xs transition-colors cursor-pointer ${
                  pendingConfirm.variant === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {pendingConfirm.confirmLabel || (pendingConfirm.isAlertOnly ? 'Mengerti' : 'Ya, Lanjutkan')}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
};
