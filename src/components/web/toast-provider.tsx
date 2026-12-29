'use client';

import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
}

export interface ToastContextValue {
  showToast: (variant: ToastVariant, message: string, durationMs?: number) => void;
  success: (message: string, durationMs?: number) => void;
  error: (message: string, durationMs?: number) => void;
  warning: (message: string, durationMs?: number) => void;
  info: (message: string, durationMs?: number) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_DURATION_MS = 4_000;
const ERROR_DURATION_MS = 6_000;
const MAX_VISIBLE_TOASTS = 5;

const TOAST_STYLE_BY_VARIANT: Record<ToastVariant, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  error: 'border-red-200 bg-red-50 text-red-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  info: 'border-blue-200 bg-blue-50 text-blue-900',
};

const TOAST_ICON_BY_VARIANT: Record<ToastVariant, typeof Info> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const ToastContext = createContext<ToastContextValue | null>(null);

function createToastId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearToastTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearToastTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearToastTimer],
  );

  const showToast = useCallback(
    (variant: ToastVariant, message: string, durationMs?: number) => {
      const id = createToastId();
      const timeoutMs = durationMs ?? (variant === 'error' ? ERROR_DURATION_MS : DEFAULT_DURATION_MS);

      setToasts((prev) => {
        const next = [...prev, { id, variant, message }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
          for (const item of evicted) {
            clearToastTimer(item.id);
          }
          return next.slice(next.length - MAX_VISIBLE_TOASTS);
        }
        return next;
      });

      if (timeoutMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, timeoutMs);
        timersRef.current.set(id, timer);
      }
    },
    [clearToastTimer, dismissToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const success = useCallback(
    (message: string, durationMs?: number) => showToast('success', message, durationMs),
    [showToast],
  );
  const error = useCallback(
    (message: string, durationMs?: number) => showToast('error', message, durationMs),
    [showToast],
  );
  const warning = useCallback(
    (message: string, durationMs?: number) => showToast('warning', message, durationMs),
    [showToast],
  );
  const info = useCallback(
    (message: string, durationMs?: number) => showToast('info', message, durationMs),
    [showToast],
  );

  const contextValue = useMemo<ToastContextValue>(
    () => ({ showToast, success, error, warning, info, dismissToast }),
    [showToast, success, error, warning, info, dismissToast],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div
        aria-live="polite"
        aria-label="알림 메시지"
        className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((item) => {
          const Icon = TOAST_ICON_BY_VARIANT[item.variant];
          const isError = item.variant === 'error';

          return (
            <div
              key={item.id}
              role={isError ? 'alert' : 'status'}
              aria-live={isError ? 'assertive' : 'polite'}
              className={cn(
                'pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm shadow-md',
                TOAST_STYLE_BY_VARIANT[item.variant],
              )}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="flex-1 break-words leading-snug">{item.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="알림 닫기"
                className={cn(
                  'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm opacity-70 transition-opacity',
                  'hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
                )}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast는 ToastProvider 내부에서만 사용할 수 있습니다.');
  }
  return context;
}
