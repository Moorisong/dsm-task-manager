import type { DashboardResponse } from '@/shared/dashboard/dashboard.types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDashboardTotals(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.total === 'number' &&
    typeof value.pending === 'number' &&
    typeof value.inProgress === 'number' &&
    typeof value.completed === 'number' &&
    typeof value.remaining === 'number'
  );
}

export function isDashboardResponse(value: unknown): value is DashboardResponse {
  if (!isRecord(value) || !isDashboardTotals(value.totals) || !Array.isArray(value.assignees)) {
    return false;
  }

  return value.assignees.every((item) => {
    if (!isRecord(item)) {
      return false;
    }

    return typeof item.assigneeId === 'string' && typeof item.assigneeName === 'string' && isDashboardTotals(item);
  });
}

