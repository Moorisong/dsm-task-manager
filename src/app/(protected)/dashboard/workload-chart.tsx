import Link from 'next/link';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/web/ui/card';
import { ROUTE_PATHS } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { AssigneeWorkload } from '@/shared/dashboard/dashboard.types';

export interface WorkloadChartProps {
  assignees: AssigneeWorkload[];
}

function buildAssigneeTasksHref(assigneeId: string): string {
  return `${ROUTE_PATHS.TASKS}?assigneeId=${encodeURIComponent(assigneeId)}`;
}

export function WorkloadChart({ assignees }: WorkloadChartProps) {
  const maxRemaining = Math.max(...assignees.map((item) => item.remaining), 1);

  return (
    <Card>
      <CardHeader>
        <CardTitle>담당자별 남은 업무</CardTitle>
        <p className="text-xs text-slate-500">미진행과 진행중 업무를 합산한 남은 업무 기준입니다.</p>
      </CardHeader>
      <CardContent>
        {assignees.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">표시할 담당자가 없습니다.</p>
        ) : (
          <ul className="space-y-3" aria-label="담당자별 남은 업무 막대그래프">
            {assignees.map((item) => {
              const widthPercent = (item.remaining / maxRemaining) * 100;

              return (
                <li key={item.assigneeId} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-3 sm:gap-4">
                  <Link
                    href={buildAssigneeTasksHref(item.assigneeId)}
                    className={cn(
                      'truncate rounded-sm text-sm font-medium text-slate-800 transition-colors',
                      'hover:text-blue-700 hover:underline focus-visible:outline-none',
                      'focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1',
                    )}
                    title={`${item.assigneeName} 업무 목록 보기`}
                  >
                    {item.assigneeName}
                  </Link>

                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-[width] duration-300"
                      style={{ width: `${widthPercent}%` }}
                    />
                  </div>

                  <span className="text-right text-sm font-semibold text-slate-900 tabular-nums">
                    {item.remaining}건
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
