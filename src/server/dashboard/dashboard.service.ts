import 'server-only';

import { prisma } from '@/server/db/prisma';
import { USER_SUMMARY_ORDER_BY, USER_SUMMARY_SELECT } from '@/server/users/user.service';
import type { DashboardResponse } from '@/shared/dashboard/dashboard.types';

import { aggregateWorkload } from './workload-aggregator';

export async function getDashboard(): Promise<DashboardResponse> {
  const [users, groupRows] = await prisma.$transaction([
    prisma.user.findMany({
      select: USER_SUMMARY_SELECT,
      orderBy: USER_SUMMARY_ORDER_BY,
    }),
    prisma.task.groupBy({
      by: ['assigneeId', 'status'],
      where: { deletedAt: null },
      orderBy: [{ assigneeId: 'asc' }, { status: 'asc' }],
      _count: { _all: true },
    }),
  ]);

  const normalizedRows = groupRows.map((row) => ({
    assigneeId: row.assigneeId,
    status: row.status,
    _count: { _all: typeof row._count === 'object' && row._count !== null ? (row._count._all ?? 0) : 0 },
  }));

  return aggregateWorkload(users, normalizedRows);
}
