import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { ToastProvider } from '@/components/web/toast-provider';
import { APP_NAME } from '@/lib/constants/ui.constants';

import './globals.css';

export const metadata: Metadata = {
  title: APP_NAME,
  description: '디자인팀 업무 배정, 진행 상태 및 담당자별 업무량 관리 시스템',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
