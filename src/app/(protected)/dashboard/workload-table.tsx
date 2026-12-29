'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/web/ui/card';
import { Select } from '@/components/web/ui/select';
import { ROUTE_PATHS } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { AssigneeWorkload, DashboardTotals } from '@/shared/dashboard/dashboard.types';

export interface WorkloadTableProps {
  assignees: AssigneeWorkload[];
}

type SortKey = keyof DashboardTotals;
type SortDirection = 'desc' | 'asc';

interface WorkloadColumnMeta {
  key: SortKey;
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

function buildAssigneeTasksHref(assigneeId: string): string {
  return `${ROUTE_PATHS.TASKS}?assigneeId=${encodeURIComponent(assigneeId)}`;
}

function isSortKey(value: string): value is SortKey {
  return WORKLOAD_COLUMNS.some((column) => column.key === value);
}

function isSortDirection(value: string): value is SortDirection {
  return value === 'desc' || value === 'asc';
}

export function WorkloadTable({ assignees }: WorkloadTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>(DEFAULT_SORT_KEY);
  const [sortDirection, setSortDirection] = useState<SortDirection>(DEFAULT_SORT_DIRECTION);

  const sortedAssignees = useMemo(() => {
    const multiplier = sortDirection === 'desc' ? -1 : 1;
    return [...assignees].sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      if (diff !== 0) {
        return diff * multiplier;
      }
      return a.assigneeName.localeCompare(b.assigneeName, 'ko');
    });
  }, [assignees, sortDirection, sortKey]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <CardTitle>담당자별 업무 현황</CardTitle>
          <p className="text-xs text-slate-500">담당자를 선택하면 해당 담당자의 업무 목록으로 이동합니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="workload-sort-key" className="whitespace-nowrap text-xs font-medium text-slate-600">
              정렬 기준
            </label>
            <Select
              id="workload-sort-key"
              value={sortKey}
              onChange={(event) => {
                const next = event.target.value;
                if (isSortKey(next)) {
                  setSortKey(next);
                }
              }}
              className="h-9 w-28 text-xs"
            >
              {WORKLOAD_COLUMNS.map((column) => (
                <option key={column.key} value={column.key}>
                  {column.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-1.5">
            <label htmlFor="workload-sort-direction" className="whitespace-nowrap text-xs font-medium text-slate-600">
              정렬 방향
            </label>
            <Select
              id="workload-sort-direction"
              value={sortDirection}
              onChange={(event) => {
                const next = event.target.value;
                if (isSortDirection(next)) {
                  setSortDirection(next);
                }
              }}
              className="h-9 w-24 text-xs"
            >
              <option value="desc">많은 순</option>
              <option value="asc">적은 순</option>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {sortedAssignees.length === 0 ? (
          <p className="px-6 pb-6 text-center text-sm text-slate-500">표시할 담당자가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                  <th scope="col" className="px-6 py-3 text-left font-medium">
                    담당자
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
                        {column.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {sortedAssignees.map((item) => (
                  <tr key={item.assigneeId} className="transition-colors hover:bg-slate-50/80">
                    <th scope="row" className="px-6 py-3 text-left font-medium text-slate-900">
                      <Link
                        href={buildAssigneeTasksHref(item.assigneeId)}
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
                          {item[column.key]}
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
