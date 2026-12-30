import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { Card, CardContent } from '@/components/web/ui/card';
import { cn } from '@/lib/utils';
import type { DashboardTotals } from '@/shared/dashboard/dashboard.types';

import { buildTasksHref, type TaskStatusFilterValue } from '../tasks/task-route.constants';

export interface DashboardSummaryProps {
  totals: DashboardTotals;
}

interface SummaryCardMeta {
  key: keyof DashboardTotals;
  label: string;
  status: TaskStatusFilterValue;
  cardClass: string;
  labelClass: string;
  valueClass: string;
}

const SUMMARY_CARD_META: readonly SummaryCardMeta[] = [
  {
    key: 'total',
    status: 'ALL',
    label: '전체',
    cardClass: 'border-slate-200 bg-white',
    labelClass: 'text-slate-600',
    valueClass: 'text-slate-900',
  },
  {
    key: 'pending',
    status: 'PENDING',
    label: '미진행',
    cardClass: 'border-slate-200 bg-white',
    labelClass: 'text-slate-600',
    valueClass: 'text-slate-800',
  },
  {
    key: 'inProgress',
    status: 'IN_PROGRESS',
    label: '진행중',
    cardClass: 'border-blue-200 bg-blue-50/40',
    labelClass: 'text-blue-700',
    valueClass: 'text-blue-900',
  },
  {
    key: 'completed',
    status: 'COMPLETED',
    label: '완료',
    cardClass: 'border-emerald-200 bg-emerald-50/40',
    labelClass: 'text-emerald-700',
    valueClass: 'text-emerald-900',
  },
];

export function DashboardSummary({ totals }: DashboardSummaryProps) {
  return (
    <section aria-label="전체 업무 요약" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {SUMMARY_CARD_META.map((meta) => (
        <Link
          key={meta.key}
          href={buildTasksHref('', meta.status)}
          className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          aria-label={meta.label + ' 업무 목록 보기'}
        >
          <Card className={cn('shadow-xs transition-colors hover:border-blue-400', meta.cardClass)}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between gap-1">
                <p className={cn('text-xs font-medium', meta.labelClass)}>{meta.label}</p>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </div>
              <p className={cn('mt-2 text-2xl font-bold tracking-tight tabular-nums', meta.valueClass)}>
                {totals[meta.key]}
                <span className="ml-1 text-sm font-medium text-slate-500">건</span>
              </p>
            </CardContent>
          </Card>
        </Link>
      ))}
    </section>
  );
}
