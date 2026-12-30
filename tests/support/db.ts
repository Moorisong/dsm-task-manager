import { randomUUID } from 'node:crypto';

import { PrismaClient, Role, TaskStatus, type Task, type User } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { kstDateFromToday } from './date';

const TEST_BCRYPT_COST = 4;
const DEFAULT_TEST_PASSWORD = 'TestPassword123!';
const DEFAULT_STARTED_AT = new Date('2026-12-20T09:00:00.000Z');
const DEFAULT_COMPLETED_AT = new Date('2026-12-20T10:30:00.000Z');
const TEST_DB_SUFFIX = '_test';
const DISALLOWED_DB_PATTERNS = [/^dsm_prod$/i, /^dsm_dev$/i, /_prod$/i, /_dev$/i] as const;
const FORBIDDEN_URL_ENV_KEYS = ['PROD_DATABASE_URL', 'PRODUCTION_DATABASE_URL', 'DEV_DATABASE_URL'] as const;
const ALLOWED_PROTOCOLS = new Set(['postgres:', 'postgresql:']);
const ASSERT_ERROR_PREFIX = '테스트 DB 검증 실패:';

const globalForTestPrisma = globalThis as unknown as { testPrisma: PrismaClient | undefined };

function parseDatabaseUrl(rawUrl: string): { normalized: string; dbName: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`${ASSERT_ERROR_PREFIX} DATABASE_URL 형식이 올바르지 않습니다.`);
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new Error(`${ASSERT_ERROR_PREFIX} 허용되지 않은 프로토콜(${parsed.protocol})입니다.`);
  }

  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  if (dbName.length === 0) {
    throw new Error(`${ASSERT_ERROR_PREFIX} 데이터베이스 이름이 지정되지 않았습니다.`);
  }

  const port = parsed.port || '5432';
  const normalized = `${parsed.protocol}//${parsed.hostname.toLowerCase()}:${port}/${dbName}`;
  return { normalized, dbName };
}

export function assertTestDatabase(connectionUrl: string | undefined = process.env.DATABASE_URL): string {
  if (typeof connectionUrl !== 'string' || connectionUrl.trim().length === 0) {
    throw new Error(`${ASSERT_ERROR_PREFIX} DATABASE_URL 환경변수가 설정되지 않았습니다.`);
  }

  const target = parseDatabaseUrl(connectionUrl);
  for (const pattern of DISALLOWED_DB_PATTERNS) {
    if (pattern.test(target.dbName)) {
      throw new Error(`${ASSERT_ERROR_PREFIX} 운영/개발 DB(${target.dbName})는 사용할 수 없습니다.`);
    }
  }

  if (!target.dbName.endsWith(TEST_DB_SUFFIX)) {
    throw new Error(`${ASSERT_ERROR_PREFIX} DB 이름(${target.dbName})은 '${TEST_DB_SUFFIX}'로 끝나야 합니다.`);
  }

  for (const envKey of FORBIDDEN_URL_ENV_KEYS) {
    const forbiddenRaw = process.env[envKey];
    if (typeof forbiddenRaw !== 'string' || forbiddenRaw.trim().length === 0) continue;

    try {
      const forbidden = parseDatabaseUrl(forbiddenRaw);
      if (forbidden.normalized === target.normalized) {
        throw new Error(`${ASSERT_ERROR_PREFIX} DATABASE_URL이 ${envKey}와 동일합니다.`);
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.message.startsWith(ASSERT_ERROR_PREFIX)) throw error;
    }
  }

  return target.dbName;
}

export function getTestPrisma(): PrismaClient {
  assertTestDatabase();
  if (!globalForTestPrisma.testPrisma) {
    globalForTestPrisma.testPrisma = new PrismaClient({ log: ['error'] });
  }
  return globalForTestPrisma.testPrisma;
}

export async function disconnectTestDatabase(): Promise<void> {
  if (!globalForTestPrisma.testPrisma) return;
  await globalForTestPrisma.testPrisma.$disconnect();
  globalForTestPrisma.testPrisma = undefined;
}

export async function resetDatabase(client?: PrismaClient): Promise<void> {
  assertTestDatabase();
  const db = client ?? getTestPrisma();
  await db.$executeRawUnsafe('TRUNCATE TABLE "Task", "User" RESTART IDENTITY CASCADE');
}

function toDateOnlyUtc(value: Date | string): Date {
  return value instanceof Date ? value : new Date(`${value}T00:00:00.000Z`);
}

export interface UserFixtureInput {
  username?: string;
  displayName?: string;
  password?: string;
  passwordHash?: string;
  role?: Role;
}

export async function createUserFixture(overrides: UserFixtureInput = {}, client?: PrismaClient): Promise<User> {
  assertTestDatabase();
  const db = client ?? getTestPrisma();
  const suffix = randomUUID().slice(0, 8);
  const passwordHash =
    overrides.passwordHash ?? (await bcrypt.hash(overrides.password ?? DEFAULT_TEST_PASSWORD, TEST_BCRYPT_COST));

  return db.user.create({
    data: {
      username: overrides.username ?? `user_${suffix}`,
      displayName: overrides.displayName ?? `테스트 사용자 ${suffix}`,
      passwordHash,
      role: overrides.role ?? Role.USER,
    },
  });
}

export interface TaskFixtureInput {
  assigneeId: string;
  title?: string;
  dueDate?: Date | string;
  memo?: string | null;
  status?: TaskStatus;
  startedAt?: Date | null;
  completedAt?: Date | null;
  deletedAt?: Date | null;
  version?: number;
  requestId?: string;
}

function resolveStatusTimestamps(
  status: TaskStatus,
  startedAtOverride: Date | null | undefined,
  completedAtOverride: Date | null | undefined,
): { startedAt: Date | null; completedAt: Date | null } {
  if (status === TaskStatus.PENDING) {
    return { startedAt: startedAtOverride ?? null, completedAt: completedAtOverride ?? null };
  }

  const startedAt = startedAtOverride ?? new Date(DEFAULT_STARTED_AT.getTime());
  if (status === TaskStatus.IN_PROGRESS) {
    return { startedAt, completedAt: completedAtOverride ?? null };
  }

  const defaultCompleted = new Date(Math.max(startedAt.getTime(), DEFAULT_COMPLETED_AT.getTime()));
  return { startedAt, completedAt: completedAtOverride ?? defaultCompleted };
}

export async function createTaskFixture(overrides: TaskFixtureInput, client?: PrismaClient): Promise<Task> {
  assertTestDatabase();
  const db = client ?? getTestPrisma();
  const status = overrides.status ?? TaskStatus.PENDING;
  const suffix = randomUUID().slice(0, 8);
  const timestamps = resolveStatusTimestamps(status, overrides.startedAt, overrides.completedAt);

  return db.task.create({
    data: {
      title: overrides.title ?? `테스트 업무 ${suffix}`,
      assigneeId: overrides.assigneeId,
      dueDate: toDateOnlyUtc(overrides.dueDate ?? kstDateFromToday(7)),
      memo: overrides.memo === undefined ? null : overrides.memo,
      status,
      startedAt: timestamps.startedAt,
      completedAt: timestamps.completedAt,
      deletedAt: overrides.deletedAt ?? null,
      version: overrides.version ?? 0,
      requestId: overrides.requestId ?? randomUUID(),
    },
  });
}

export interface StandardFixtures {
  readonly adminA: User;
  readonly userB: User;
  readonly userC: User;
  readonly userD: User;
  readonly tasks: {
    readonly pendingForB: Task;
    readonly inProgressForB: Task;
    readonly completedForB: Task;
    readonly pendingForC: Task;
    readonly inProgressForC: Task;
    readonly completedForC: Task;
  };
}

export async function createStandardFixtures(client?: PrismaClient): Promise<StandardFixtures> {
  assertTestDatabase();
  const db = client ?? getTestPrisma();
  const suffix = randomUUID().slice(0, 8);
  const passwordHash = await bcrypt.hash(DEFAULT_TEST_PASSWORD, TEST_BCRYPT_COST);

  const [adminA, userB, userC, userD] = await Promise.all([
    createUserFixture({ username: `admin_a_${suffix}`, displayName: '관리자 A', role: Role.ADMIN, passwordHash }, db),
    createUserFixture({ username: `user_b_${suffix}`, displayName: '사용자 B', role: Role.USER, passwordHash }, db),
    createUserFixture({ username: `user_c_${suffix}`, displayName: '사용자 C', role: Role.USER, passwordHash }, db),
    createUserFixture({ username: `user_d_${suffix}`, displayName: '사용자 D', role: Role.USER, passwordHash }, db),
  ]);

  const [pendingForB, inProgressForB, completedForB, pendingForC, inProgressForC, completedForC] = await Promise.all([
    createTaskFixture(
      { assigneeId: userB.id, title: 'B 미진행', dueDate: kstDateFromToday(1), status: TaskStatus.PENDING },
      db,
    ),
    createTaskFixture(
      { assigneeId: userB.id, title: 'B 진행중', dueDate: kstDateFromToday(2), status: TaskStatus.IN_PROGRESS },
      db,
    ),
    createTaskFixture(
      { assigneeId: userB.id, title: 'B 완료', dueDate: kstDateFromToday(3), status: TaskStatus.COMPLETED },
      db,
    ),
    createTaskFixture(
      { assigneeId: userC.id, title: 'C 미진행', dueDate: kstDateFromToday(4), status: TaskStatus.PENDING },
      db,
    ),
    createTaskFixture(
      { assigneeId: userC.id, title: 'C 진행중', dueDate: kstDateFromToday(5), status: TaskStatus.IN_PROGRESS },
      db,
    ),
    createTaskFixture(
      { assigneeId: userC.id, title: 'C 완료', dueDate: kstDateFromToday(6), status: TaskStatus.COMPLETED },
      db,
    ),
  ]);

  return {
    adminA,
    userB,
    userC,
    userD,
    tasks: { pendingForB, inProgressForB, completedForB, pendingForC, inProgressForC, completedForC },
  };
}
