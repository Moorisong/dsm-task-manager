import { STATUS_META, type UiTaskStatus } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';

export interface StatusBadgeProps {
  status: UiTaskStatus;
  className?: string;
}

const DOT_CLASS_BY_STATUS: ReadonlyMap<UiTaskStatus, string> = new Map<UiTaskStatus, string>([
  ['PENDING', 'bg-slate-500'],
  ['IN_PROGRESS', 'bg-blue-600'],
  ['COMPLETED', 'bg-emerald-600'],
]);

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const meta = STATUS_META.get(status);
  const dotClass = DOT_CLASS_BY_STATUS.get(status) ?? 'bg-slate-400';

  if (!meta) {
    return null;
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
        meta.badgeClass,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
