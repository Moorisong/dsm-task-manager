import { Role } from '@prisma/client';

export type SeedPasswordEnvKey = 'SEED_ADMIN_PASSWORD' | 'SEED_USER_PASSWORD';

export interface SeedAccountDefinition {
  readonly username: string;
  readonly displayName: string;
  readonly role: Role;
  readonly passwordEnvKey: SeedPasswordEnvKey;
}

export const SEED_ACCOUNTS: readonly SeedAccountDefinition[] = [
  {
    username: 'admin',
    displayName: '관리자',
    role: Role.ADMIN,
    passwordEnvKey: 'SEED_ADMIN_PASSWORD',
  },
  {
    username: 'user1',
    displayName: '담당자 1',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user2',
    displayName: '담당자 2',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user3',
    displayName: '담당자 3',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user4',
    displayName: '담당자 4',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user5',
    displayName: '담당자 5',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user6',
    displayName: '담당자 6',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user7',
    displayName: '담당자 7',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
] as const;
