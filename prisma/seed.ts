import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { config } from 'dotenv';

import { SEED_ACCOUNTS, type SeedAccountDefinition } from './seed-accounts';

config();

const BCRYPT_COST = 10;
const MAX_PASSWORD_UTF8_BYTES = 72;

class SeedValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedValidationError';
  }
}

interface ValidatedSeedAccount {
  readonly account: SeedAccountDefinition;
  readonly password: string;
}

function utf8ByteLength(value: string): number {
  return Buffer.byteLength(value, 'utf8');
}

function validateSeedAccounts(accounts: readonly SeedAccountDefinition[]): ValidatedSeedAccount[] {
  return accounts.map((account) => {
    const rawPassword = process.env[account.passwordEnvKey];
    if (typeof rawPassword !== 'string' || rawPassword.length === 0) {
      throw new SeedValidationError(
        `필수 환경변수 ${account.passwordEnvKey}가 설정되지 않았습니다. (계정: ${account.username})`,
      );
    }

    const byteLength = utf8ByteLength(rawPassword);
    if (byteLength > MAX_PASSWORD_UTF8_BYTES) {
      throw new SeedValidationError(
        `${account.passwordEnvKey}는 UTF-8 기준 ${MAX_PASSWORD_UTF8_BYTES}바이트 이하여야 합니다. ` +
          `(현재 ${byteLength}바이트, 계정: ${account.username})`,
      );
    }

    return { account, password: rawPassword };
  });
}

function formatSafeErrorMessage(error: unknown): string {
  if (error instanceof SeedValidationError) {
    return error.message;
  }

  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    return `데이터베이스 처리 중 오류가 발생했습니다. (code: ${error.code})`;
  }

  return '시드 실행 중 예기치 않은 오류가 발생했습니다.';
}

const prisma = new PrismaClient({
  log: ['error'],
});

async function main(): Promise<void> {
  const validatedAccounts = validateSeedAccounts(SEED_ACCOUNTS);

  for (const { account, password } of validatedAccounts) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    await prisma.user.upsert({
      where: { username: account.username },
      update: {},
      create: {
        username: account.username,
        displayName: account.displayName,
        passwordHash,
        role: account.role,
      },
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error(`[seed] ${formatSafeErrorMessage(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    if (process.exitCode === 1) {
      process.exit(1);
    }
  });
