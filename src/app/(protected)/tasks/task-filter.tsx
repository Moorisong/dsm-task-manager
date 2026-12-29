'use client';

import type { ChangeEvent } from 'react';

import { Button } from '@/components/web/ui/button';
import { cn } from '@/lib/utils';
import type { UserSummary } from '@/shared/user/user.types';

const FILTER_SELECT_ID = 'task-assignee-filter';
const FILTER_LABEL = '담당자';
const ALL_OPTION_LABEL = '전체 보기';
const LOADING_TEXT = '담당자 목록을 불러오는 중...';
const RETRY_LABEL = '다시 시도';

export interface TaskFilterProps {
  users: UserSummary[];
  selectedAssigneeId: string;
  isUsersLoading: boolean;
  usersError: string | null;
  onChange: (assigneeId: string) => void;
  onRetryUsers: () => void;
}

export function TaskFilter({
  users,
  selectedAssigneeId,
  isUsersLoading,
  usersError,
  onChange,
  onRetryUsers,
}: TaskFilterProps) {
  const handleSelectChange = (event: ChangeEvent<HTMLSelectElement>) => {
    onChange(event.target.value);
  };

  const isSelectDisabled = isUsersLoading && users.length === 0;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={FILTER_SELECT_ID} className="whitespace-nowrap text-sm font-medium text-slate-700">
          {FILTER_LABEL}
        </label>
        <select
          id={FILTER_SELECT_ID}
          value={selectedAssigneeId}
          onChange={handleSelectChange}
          disabled={isSelectDisabled}
          aria-busy={isUsersLoading}
          className={cn(
            'h-9 min-w-40 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-xs',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
            'focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500',
          )}
        >
          <option value="">{ALL_OPTION_LABEL}</option>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.displayName}
            </option>
          ))}
        </select>
        {isUsersLoading && (
          <span role="status" className="text-xs text-slate-500">
            {LOADING_TEXT}
          </span>
        )}
      </div>

      {usersError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-red-700">
          <span>{usersError}</span>
          <Button type="button" variant="outline" size="sm" onClick={onRetryUsers} className="h-7 px-2.5 text-xs">
            {RETRY_LABEL}
          </Button>
        </div>
      )}
    </div>
  );
}
