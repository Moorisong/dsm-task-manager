'use client';

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/web/ui/card';
import { cn } from '@/lib/utils';
import type { AssigneeWorkload, DashboardTotals } from '@/shared/dashboard/dashboard.types';

import { buildTasksHref } from '../tasks/task-route.constants';

export interface WorkloadTableProps {
  assignees: AssigneeWorkload[];
}

type SortKey = 'assigneeName' | keyof DashboardTotals;
type SortDirection = 'desc' | 'asc';

interface WorkloadColumnMeta {
  key: keyof DashboardTotals;
  label: string;
  cellClass: string;
}

const WORKLOAD_COLUMNS: readonly WorkloadColumnMeta[] = [
  { key: 'total', label: '전체', cellClass: 'text-slate-900' },
  { key: 'pending', label: '미진행', cellClass: 'text-slate-700' },
  { key: 'inProgress', label: '진행중', cellClass: 'text-blue-700' },
  { key: 'completed', label: '완료', cellClass: 'text-emerald-700' },
  { key: 'remaining', label: '남은 업무', cellClass: 'font-semibold text-blue-700' },
];

const DEFAULT_SORT_KEY: SortKey = 'remaining';
const DEFAULT_SORT_DIRECTION: SortDirection = 'desc';

function getSortIcon(isSorted: boolean, direction: SortDirection) {
  if (!isSorted) {
    return <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />;
  }
  return direction === 'asc' ? (
    <ArrowUp className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
  ) : (
    <ArrowDown className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
  );
}

export function WorkloadTable({ assignees }: WorkloadTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>(DEFAULT_SORT_KEY);
  const [sortDirection, setSortDirection] = useState<SortDirection>(DEFAULT_SORT_DIRECTION);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
      return;
    }
    setSortKey(key);
    setSortDirection(key === 'assigneeName' ? 'asc' : 'desc');
  };

  const sortedAssignees = useMemo(() => {
    const multiplier = sortDirection === 'desc' ? -1 : 1;
    return [...assignees].sort((a, b) => {
      if (sortKey === 'assigneeName') {
        const nameDiff = a.assigneeName.localeCompare(b.assigneeName, 'ko');
        if (nameDiff !== 0) {
          return nameDiff * multiplier;
        }
        return a.assigneeId.localeCompare(b.assigneeId);
      }

      const diff = a[sortKey] - b[sortKey];
      if (diff !== 0) {
        return diff * multiplier;
      }
      const nameDiff = a.assigneeName.localeCompare(b.assigneeName, 'ko');
      if (nameDiff !== 0) {
        return nameDiff;
      }
      return a.assigneeId.localeCompare(b.assigneeId);
    });
  }, [assignees, sortDirection, sortKey]);

  const maxRemaining = Math.max(1, ...assignees.map((item) => item.remaining));
  const isAssigneeSorted = sortKey === 'assigneeName';

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle>담당자별 업무 현황</CardTitle>
        <p className="text-xs text-slate-500">
          담당자 이름을 누르면 업무 목록으로 이동합니다. 제목을 누르면 정렬됩니다.
        </p>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {sortedAssignees.length === 0 ? (
          <p className="px-6 pb-6 text-center text-sm text-slate-500">표시할 담당자가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                  <th
                    scope="col"
                    aria-sort={isAssigneeSorted ? (sortDirection === 'desc' ? 'descending' : 'ascending') : 'none'}
                    className={cn(
                      'px-6 py-3 text-left whitespace-nowrap',
                      isAssigneeSorted ? 'bg-blue-50 font-semibold text-blue-800' : 'font-medium',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('assigneeName')}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-sm transition-colors hover:text-blue-700',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1',
                      )}
                    >
                      <span>담당자</span>
                      {getSortIcon(isAssigneeSorted, sortDirection)}
                    </button>
                  </th>
                  {WORKLOAD_COLUMNS.map((column) => {
                    const isSorted = column.key === sortKey;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        aria-sort={isSorted ? (sortDirection === 'desc' ? 'descending' : 'ascending') : 'none'}
                        className={cn(
                          'px-4 py-3 text-right whitespace-nowrap',
                          isSorted ? 'bg-blue-50 font-semibold text-blue-800' : 'font-medium',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => handleSort(column.key)}
                          className={cn(
                            'inline-flex items-center justify-end gap-1 rounded-sm transition-colors hover:text-blue-700',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1',
                          )}
                        >
                          <span>{column.label}</span>
                          {getSortIcon(isSorted, sortDirection)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {sortedAssignees.map((item) => (
                  <tr key={item.assigneeId} className="transition-colors hover:bg-slate-50/80">
                    <th
                      scope="row"
                      className={cn(
                        'px-6 py-3 text-left font-medium text-slate-900',
                        isAssigneeSorted && 'bg-blue-50/60',
                      )}
                    >
                      <Link
                        href={buildTasksHref(item.assigneeId)}
                        className={cn(
                          'rounded-sm text-blue-700 transition-colors hover:underline',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
                          'focus-visible:ring-offset-1',
                        )}
                      >
                        {item.assigneeName}
                      </Link>
                    </th>
                    {WORKLOAD_COLUMNS.map((column) => {
                      const isSorted = column.key === sortKey;
                      return (
                        <td
                          key={column.key}
                          className={cn(
                            'px-4 py-3 text-right tabular-nums whitespace-nowrap',
                            column.cellClass,
                            isSorted && 'bg-blue-50/60 font-semibold',
                          )}
                        >
                          {column.key === 'remaining' ? (
                            <div className="flex min-w-20 items-center justify-end gap-2">
                              <div className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                                <div
                                  className="h-full rounded-full bg-blue-500"
                                  style={{ width: String((item.remaining / maxRemaining) * 100) + '%' }}
                                />
                              </div>
                              <span className="min-w-5">{item.remaining}</span>
                            </div>
                          ) : (
                            item[column.key]
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
