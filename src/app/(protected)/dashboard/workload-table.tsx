import Link from 'next/link';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/web/ui/card';
import { ROUTE_PATHS } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { AssigneeWorkload, DashboardTotals } from '@/shared/dashboard/dashboard.types';

export interface WorkloadTableProps {
  assignees: AssigneeWorkload[];
}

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

function buildAssigneeTasksHref(assigneeId: string): string {
  return `${ROUTE_PATHS.TASKS}?assigneeId=${encodeURIComponent(assigneeId)}`;
}

export function WorkloadTable({ assignees }: WorkloadTableProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>담당자별 업무 현황</CardTitle>
        <p className="text-xs text-slate-500">담당자를 선택하면 해당 담당자의 업무 목록으로 이동합니다.</p>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {assignees.length === 0 ? (
          <p className="px-6 pb-6 text-center text-sm text-slate-500">표시할 담당자가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                  <th scope="col" className="px-6 py-3 text-left font-medium">
                    담당자
                  </th>
                  {WORKLOAD_COLUMNS.map((column) => (
                    <th key={column.key} scope="col" className="px-4 py-3 text-right font-medium whitespace-nowrap">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {assignees.map((item) => (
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
                    {WORKLOAD_COLUMNS.map((column) => (
                      <td
                        key={column.key}
                        className={cn('px-4 py-3 text-right tabular-nums whitespace-nowrap', column.cellClass)}
                      >
                        {item[column.key]}
                      </td>
                    ))}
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
