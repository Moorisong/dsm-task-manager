import { Card, CardContent, CardHeader, CardTitle } from '@/components/web/ui/card';
import { cn } from '@/lib/utils';
import type { DashboardTotals } from '@/shared/dashboard/dashboard.types';

export interface WorkloadChartProps {
  totals: DashboardTotals;
}

interface StatusSegmentMeta {
  key: 'completed' | 'inProgress' | 'pending';
  label: string;
  barClass: string;
  dotClass: string;
  textClass: string;
}

const STATUS_SEGMENTS: readonly StatusSegmentMeta[] = [
  {
    key: 'completed',
    label: '완료',
    barClass: 'bg-emerald-600',
    dotClass: 'bg-emerald-600',
    textClass: 'text-emerald-700',
  },
  {
    key: 'inProgress',
    label: '진행중',
    barClass: 'bg-blue-600',
    dotClass: 'bg-blue-600',
    textClass: 'text-blue-700',
  },
  {
    key: 'pending',
    label: '미진행',
    barClass: 'bg-slate-400',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-700',
  },
];

function formatPercent(count: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

export function WorkloadChart({ totals }: WorkloadChartProps) {
  const hasTasks = totals.total > 0;
  const completionRate = formatPercent(totals.completed, totals.total);
  const inProgressRate = formatPercent(totals.inProgress, totals.total);
  const pendingRate = formatPercent(totals.pending, totals.total);
  const progressAriaLabel =
    `전체 업무 진행 현황: 완료 ${completionRate}%, ` + `진행중 ${inProgressRate}%, 미진행 ${pendingRate}%`;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>전체 업무 진행 현황</CardTitle>
          <p className="text-xs text-slate-500">전체 업무 기준 상태별 비율입니다.</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium text-slate-500">전체 완료율</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-emerald-700">{completionRate}%</p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {hasTasks ? (
          <div
            role="img"
            aria-label={progressAriaLabel}
            className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100"
          >
            {STATUS_SEGMENTS.map((segment) => {
              const count = totals[segment.key];
              if (count <= 0) {
                return null;
              }
              const widthPercent = (count / totals.total) * 100;

              return (
                <div
                  key={segment.key}
                  className={cn('h-full transition-[width] duration-300', segment.barClass)}
                  style={{ width: `${widthPercent}%` }}
                />
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="h-4 w-full rounded-full bg-slate-100" aria-hidden="true" />
            <p className="text-xs text-slate-500">등록된 업무가 없어 진행 현황을 표시할 수 없습니다.</p>
          </div>
        )}

        <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm" aria-label="상태별 비율 범례">
          {STATUS_SEGMENTS.map((segment) => {
            const count = totals[segment.key];
            const percent = formatPercent(count, totals.total);

            return (
              <li key={segment.key} className="inline-flex items-center gap-2">
                <span className={cn('h-2.5 w-2.5 rounded-full', segment.dotClass)} aria-hidden="true" />
                <span className="font-medium text-slate-700">{segment.label}</span>
                <span className={cn('tabular-nums font-semibold', segment.textClass)}>{percent}%</span>
                <span className="tabular-nums text-xs text-slate-500">({count}건)</span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
