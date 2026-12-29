import '../support/setup-env';

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { Role, TaskStatus } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { SEED_ACCOUNTS } from '../../prisma/seed-accounts';
import {
  assertTestDatabase,
  createTaskFixture,
  createUserFixture,
  disconnectTestDatabase,
  getTestPrisma,
  resetDatabase,
} from '../support/db';

const T1 = new Date('2026-12-20T09:00:00.000Z');
const T2 = new Date('2026-12-20T10:00:00.000Z');

describe('I12: PostgreSQL DB 무결성 제약 및 seed 재실행 안전성', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  // 시나리오: I12-fk-and-unique-constraints
  // 검증 내용: FK 위반, ON DELETE RESTRICT, UNIQUE(username, requestId) 제약을 실제 DB에서 거부하는지 검증
  // 예상 결과: 각 제약 위반 INSERT/DELETE가 PostgreSQL 에러로 거부됨
  it('I12: FK, ON DELETE RESTRICT, UNIQUE(username, requestId) 제약을 DB 수준에서 강제한다', async () => {
    const db = getTestPrisma();
    const user = await createUserFixture({ username: 'integrity_user', role: Role.USER });
    const existingTask = await createTaskFixture({ assigneeId: user.id });

    // 1. 존재하지 않는 assigneeId FK 위반
    await expect(
      db.task.create({
        data: {
          title: 'FK 위반 업무',
          assigneeId: randomUUID(),
          dueDate: new Date('2026-12-31T00:00:00.000Z'),
          status: TaskStatus.PENDING,
          requestId: randomUUID(),
        },
      }),
    ).rejects.toThrow();

    // 2. 업무가 연결된 사용자 삭제 시 ON DELETE RESTRICT 위반
    await expect(db.user.delete({ where: { id: user.id } })).rejects.toThrow();

    // 3. 중복 username UNIQUE 위반
    await expect(createUserFixture({ username: user.username })).rejects.toThrow();

    // 4. 중복 requestId UNIQUE 위반
    await expect(
      db.task.create({
        data: {
          title: 'requestId 중복',
          assigneeId: user.id,
          dueDate: new Date('2026-12-31T00:00:00.000Z'),
          status: TaskStatus.PENDING,
          requestId: existingTask.requestId,
        },
      }),
    ).rejects.toThrow();
  });

  // 시나리오: I12-status-timestamps-and-version-checks
  // 검증 내용: Task_status_timestamps_check의 모든 위반 패턴 및 version < 0 CHECK 제약 위반 거부 검증
  // 예상 결과: 모든 위반 INSERT가 CHECK 제약 오류로 거부됨
  it('I12: Task_status_timestamps_check 모든 위반 패턴과 version < 0을 DB CHECK 제약으로 거부한다', async () => {
    const db = getTestPrisma();
    const user = await createUserFixture({ username: 'check_user', role: Role.USER });

    const invalidCases: Array<{
      label: string;
      status: TaskStatus;
      startedAt: Date | null;
      completedAt: Date | null;
      version: number;
    }> = [
      { label: 'PENDING + startedAt', status: TaskStatus.PENDING, startedAt: T1, completedAt: null, version: 0 },
      { label: 'PENDING + completedAt', status: TaskStatus.PENDING, startedAt: null, completedAt: T2, version: 0 },
      { label: 'PENDING + both', status: TaskStatus.PENDING, startedAt: T1, completedAt: T2, version: 0 },
      { label: 'IN_PROGRESS + null', status: TaskStatus.IN_PROGRESS, startedAt: null, completedAt: null, version: 0 },
      {
        label: 'IN_PROGRESS + completedAt',
        status: TaskStatus.IN_PROGRESS,
        startedAt: T1,
        completedAt: T2,
        version: 0,
      },
      { label: 'COMPLETED + both null', status: TaskStatus.COMPLETED, startedAt: null, completedAt: null, version: 0 },
      {
        label: 'COMPLETED + startedAt null',
        status: TaskStatus.COMPLETED,
        startedAt: null,
        completedAt: T2,
        version: 0,
      },
      {
        label: 'COMPLETED + completedAt null',
        status: TaskStatus.COMPLETED,
        startedAt: T1,
        completedAt: null,
        version: 0,
      },
      {
        label: 'COMPLETED + completedAt < startedAt',
        status: TaskStatus.COMPLETED,
        startedAt: T2,
        completedAt: T1,
        version: 0,
      },
      { label: 'version -1', status: TaskStatus.PENDING, startedAt: null, completedAt: null, version: -1 },
    ];

    for (const item of invalidCases) {
      await expect(
        db.$executeRaw`
          INSERT INTO "Task" (
            "title", "assigneeId", "dueDate", "status",
            "startedAt", "completedAt", "version", "requestId", "updatedAt"
          )
          VALUES (
            ${item.label}, ${user.id}::uuid, '2026-12-31'::date, ${item.status}::"TaskStatus",
            ${item.startedAt}, ${item.completedAt}, ${item.version}, ${randomUUID()}::uuid, NOW()
          )
        `,
      ).rejects.toThrow();
    }
  });

  // 시나리오: I12-seed-idempotency
  // 검증 내용: 실제 prisma/seed.ts를 서로 다른 비밀번호로 2회 실행해도 기존 계정 해시와 업무가 보존되는지 검증
  // 예상 결과: seed 계정 수 동일, 기존 id/passwordHash/displayName/role 불변, 생성된 업무 보존
  it('I12: seed 재실행 시 기존 계정 해시와 업무 데이터를 덮어쓰지 않고 보존한다', async () => {
    assertTestDatabase();
    const db = getTestPrisma();
    const tsxBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'tsx');
    const seedPath = path.resolve(process.cwd(), 'prisma', 'seed.ts');

    const runSeed = (adminPassword: string, userPassword: string): void => {
      execFileSync(tsxBin, [seedPath], {
        env: {
          ...process.env,
          SEED_ADMIN_PASSWORD: adminPassword,
          SEED_USER_PASSWORD: userPassword,
        },
        stdio: 'pipe',
      });
    };

    runSeed('SeedAdminPass1!', 'SeedUserPass1!');

    const firstUsers = await db.user.findMany({ orderBy: { username: 'asc' } });
    expect(firstUsers).toHaveLength(SEED_ACCOUNTS.length);

    const targetUser = firstUsers.find((u) => u.role === Role.USER);
    expect(targetUser).toBeDefined();
    if (!targetUser) {
      return;
    }

    const preservedTask = await createTaskFixture({
      assigneeId: targetUser.id,
      title: '시드 보존 확인 업무',
    });

    // 다른 비밀번호로 재실행해도 update: {} 이므로 기존 해시와 업무가 보존되어야 한다.
    runSeed('SeedAdminPass2!', 'SeedUserPass2!');

    const secondUsers = await db.user.findMany({ orderBy: { username: 'asc' } });
    expect(secondUsers).toHaveLength(firstUsers.length);
    for (let index = 0; index < firstUsers.length; index += 1) {
      const before = firstUsers[index];
      const after = secondUsers[index];
      expect(after?.id).toBe(before?.id);
      expect(after?.username).toBe(before?.username);
      expect(after?.displayName).toBe(before?.displayName);
      expect(after?.role).toBe(before?.role);
      expect(after?.passwordHash).toBe(before?.passwordHash);
    }

    const dbTask = await db.task.findUnique({ where: { id: preservedTask.id } });
    expect(dbTask?.title).toBe('시드 보존 확인 업무');
    expect(dbTask?.assigneeId).toBe(targetUser.id);
  });
});
