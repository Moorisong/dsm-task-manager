'use client';

import { AlertCircle, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { SESSION_EXPIRED_EVENT } from '@/lib/api/axios-client';
import { AUTH_ERROR_MESSAGES, LOGIN_SESSION_EXPIRED_PATH } from '@/lib/constants/ui.constants';

function extractSessionExpiredMessage(event: Event): string {
  if (event instanceof CustomEvent) {
    const detail: unknown = event.detail;
    if (
      typeof detail === 'object' &&
      detail !== null &&
      'message' in detail &&
      typeof detail.message === 'string' &&
      detail.message.trim().length > 0
    ) {
      return detail.message;
    }
  }

  return AUTH_ERROR_MESSAGES.SESSION_EXPIRED;
}

export function SessionExpiredBanner() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleSessionExpired = (event: Event) => {
      setMessage(extractSessionExpiredMessage(event));
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, []);

  if (message === null) {
    return null;
  }

  return (
    <div role="alert" className="border-b border-amber-200 bg-amber-50 text-amber-950">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2 text-sm">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="leading-snug">{message}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={LOGIN_SESSION_EXPIRED_PATH}
            className={
              'inline-flex h-8 items-center justify-center rounded-md bg-blue-600 px-3 text-xs font-medium ' +
              'text-white transition-colors hover:bg-blue-700 focus-visible:outline-none ' +
              'focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1'
            }
          >
            다시 로그인
          </Link>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="세션 만료 안내 닫기"
            className={
              'inline-flex h-8 w-8 items-center justify-center rounded-md text-amber-800 transition-colors ' +
              'hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'
            }
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
