import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/server/db/prisma';
import type { UserSummary } from '@/shared/user/user.types';

export const USER_SUMMARY_SELECT = {
  id: true,
  displayName: true,
} as const satisfies Prisma.UserSelect;

export const USER_SUMMARY_ORDER_BY: Prisma.UserOrderByWithRelationInput[] = [{ displayName: 'asc' }, { id: 'asc' }];

export async function listUsers(): Promise<UserSummary[]> {
  return prisma.user.findMany({
    select: USER_SUMMARY_SELECT,
    orderBy: USER_SUMMARY_ORDER_BY,
  });
}

export async function userExists(id: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true },
  });

  return user !== null;
}
