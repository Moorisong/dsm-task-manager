import 'server-only';

import { randomBytes } from 'node:crypto';

import * as bcrypt from 'bcrypt';

import { PASSWORD_MAX_BYTES, utf8ByteLength } from '@/shared/auth/login.schema';

import { BCRYPT_COST } from './auth.constants';

let dummyHashPromise: Promise<string> | null = null;

export async function hashPassword(plain: string): Promise<string> {
  if (utf8ByteLength(plain) > PASSWORD_MAX_BYTES) {
    throw new Error(`비밀번호는 UTF-8 기준 ${PASSWORD_MAX_BYTES}바이트 이하이어야 합니다.`);
  }

  return bcrypt.hash(plain, BCRYPT_COST);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (utf8ByteLength(plain) > PASSWORD_MAX_BYTES) {
    return false;
  }

  return bcrypt.compare(plain, hash);
}

export function getDummyHash(): Promise<string> {
  if (dummyHashPromise === null) {
    const dummySecret = randomBytes(24).toString('base64url');
    dummyHashPromise = bcrypt.hash(dummySecret, BCRYPT_COST).catch((err: unknown) => {
      dummyHashPromise = null;
      throw err;
    });
  }

  return dummyHashPromise;
}
