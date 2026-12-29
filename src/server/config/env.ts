import 'server-only';

import { z } from 'zod';

const optionalUrlSchema = z.preprocess((value) => (value === '' ? undefined : value), z.string().url().optional());

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(1),
  AUTH_URL: z.string().url(),
  DISCORD_WEBHOOK_URL: optionalUrlSchema,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    AUTH_URL: process.env.AUTH_URL,
    DISCORD_WEBHOOK_URL: process.env.DISCORD_WEBHOOK_URL,
  });

  if (!parsed.success) {
    const invalidKeys = Array.from(new Set(parsed.error.issues.map((issue) => issue.path.join('.')))).join(', ');
    throw new Error(`유효하지 않은 서버 환경 변수: ${invalidKeys}`);
  }

  return parsed.data;
}
