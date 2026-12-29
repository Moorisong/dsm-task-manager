import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { LOGIN_SESSION_EXPIRED_PATH } from '@/lib/constants/ui.constants';
import { getCurrentUser } from '@/server/users/current-user';

import { ASSIGNEE_QUERY_KEY } from './task-route.constants';
import { TasksWorkspace } from './tasks-workspace';

export const metadata: Metadata = {
  title: '업무 목록',
};

const LOADING_FALLBACK_TEXT = '업무 목록을 불러오는 중입니다...';

interface TasksPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function extractInitialAssigneeId(value: string | string[] | undefined): string {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    return value[0] ?? '';
  }

  return '';
}

export default async function TasksPage({ searchParams }: TasksPageProps) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect(LOGIN_SESSION_EXPIRED_PATH);
  }

  const resolvedSearchParams = await searchParams;
  const initialAssigneeId = extractInitialAssigneeId(resolvedSearchParams[ASSIGNEE_QUERY_KEY]);

  return (
    <Suspense
      fallback={
        <div
          role="status"
          className="rounded-lg border border-slate-200 bg-white px-4 py-12 text-center text-sm text-slate-600"
        >
          {LOADING_FALLBACK_TEXT}
        </div>
      }
    >
      <TasksWorkspace
        currentUser={{
          id: currentUser.id,
          displayName: currentUser.displayName,
          role: currentUser.role,
        }}
        initialAssigneeId={initialAssigneeId}
      />
    </Suspense>
  );
}
