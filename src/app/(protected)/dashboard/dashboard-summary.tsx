import { Card, CardContent } from '@/components/web/ui/card';
import { cn } from '@/lib/utils';
import type { DashboardTotals } from '@/shared/dashboard/dashboard.types';

export interface DashboardSummaryProps {
  totals: DashboardTotals;
}

interface SummaryCardMeta {
  key: keyof DashboardTotals;
  label: string;
  cardClass: string;
  labelClass: string;
  valueClass: string;
}

const SUMMARY_CARD_META: readonly SummaryCardMeta[] = [
  {
    key: 'total',
    label: '전체',
    cardClass: 'border-slate-200 bg-white',
    labelClass: 'text-slate-600',
    valueClass: 'text-slate-900',
  },
  {
    key: 'pending',
    label: '미진행',
    cardClass: 'border-slate-200 bg-white',
    labelClass: 'text-slate-600',
    valueClass: 'text-slate-800',
  },
  {
    key: 'inProgress',
    label: '진행중',
    cardClass: 'border-blue-200 bg-blue-50/40',
    labelClass: 'text-blue-700',
    valueClass: 'text-blue-900',
  },
  {
    key: 'completed',
    label: '완료',
    cardClass: 'border-emerald-200 bg-emerald-50/40',
    labelClass: 'text-emerald-700',
    valueClass: 'text-emerald-900',
  },
  {
    key: 'remaining',
    label: '남은 업무',
    cardClass: 'border-blue-300 bg-blue-50',
    labelClass: 'text-blue-800',
    valueClass: 'text-blue-700',
  },
];

export function DashboardSummary({ totals }: DashboardSummaryProps) {
  return (
    <section aria-label="전체 업무 요약" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {SUMMARY_CARD_META.map((meta) => (
        <Card key={meta.key} className={cn('shadow-xs', meta.cardClass)}>
          <CardContent className="p-4">
            <p className={cn('text-xs font-medium', meta.labelClass)}>{meta.label}</p>
            <p className={cn('mt-2 text-2xl font-bold tracking-tight tabular-nums', meta.valueClass)}>
              {totals[meta.key]}
              <span className="ml-1 text-sm font-medium text-slate-500">건</span>
            </p>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
