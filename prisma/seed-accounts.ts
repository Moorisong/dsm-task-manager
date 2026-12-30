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
    displayName: '디자이너A',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user2',
    displayName: '디자이너B',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user3',
    displayName: '디자이너C',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user4',
    displayName: '디자이너D',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user5',
    displayName: '디자이너E',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user6',
    displayName: '디자이너F',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
  {
    username: 'user7',
    displayName: '디자이너G',
    role: Role.USER,
    passwordEnvKey: 'SEED_USER_PASSWORD',
  },
] as const;
