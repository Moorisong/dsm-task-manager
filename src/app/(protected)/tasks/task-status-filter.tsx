'use client';

import { cn } from '@/lib/utils';
import type { TaskDetail } from '@/shared/task/task.types';

export type TaskStatusFilterValue = 'ALL' | TaskDetail['status'];

export interface TaskStatusCounts {
  ALL: number;
  PENDING: number;
  IN_PROGRESS: number;
  COMPLETED: number;
}

export interface TaskStatusFilterProps {
  selectedStatus: TaskStatusFilterValue;
  counts: TaskStatusCounts;
  onChange: (status: TaskStatusFilterValue) => void;
}

interface StatusFilterItemMeta {
  value: TaskStatusFilterValue;
  label: string;
  activeClass: string;
  inactiveClass: string;
  activeCountClass: string;
  inactiveCountClass: string;
}

const STATUS_FILTER_ITEMS: readonly StatusFilterItemMeta[] = [
  {
    value: 'ALL',
    label: '전체',
    activeClass: 'border-slate-900 bg-slate-900 text-white',
    inactiveClass: 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
    activeCountClass: 'bg-white/20 text-white',
    inactiveCountClass: 'bg-slate-100 text-slate-600',
  },
  {
    value: 'PENDING',
    label: '미진행',
    activeClass: 'border-slate-600 bg-slate-600 text-white',
    inactiveClass: 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100',
    activeCountClass: 'bg-white/20 text-white',
    inactiveCountClass: 'bg-slate-200/70 text-slate-700',
  },
  {
    value: 'IN_PROGRESS',
    label: '진행중',
    activeClass: 'border-blue-600 bg-blue-600 text-white',
    inactiveClass: 'border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100/70',
    activeCountClass: 'bg-white/20 text-white',
    inactiveCountClass: 'bg-blue-100 text-blue-800',
  },
  {
    value: 'COMPLETED',
    label: '완료',
    activeClass: 'border-emerald-600 bg-emerald-600 text-white',
    inactiveClass: 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/70',
    activeCountClass: 'bg-white/20 text-white',
    inactiveCountClass: 'bg-emerald-100 text-emerald-800',
  },
];

export function TaskStatusFilter({ selectedStatus, counts, onChange }: TaskStatusFilterProps) {
  return (
    <div role="group" aria-label="상태별 업무 필터" className="flex flex-wrap items-center gap-2">
      {STATUS_FILTER_ITEMS.map((item) => {
        const isSelected = selectedStatus === item.value;
        const count = counts[item.value];

        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(item.value)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1',
              isSelected ? item.activeClass : item.inactiveClass,
            )}
          >
            <span>{item.label}</span>
            <span
              className={cn(
                'inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none',
                isSelected ? item.activeCountClass : item.inactiveCountClass,
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
