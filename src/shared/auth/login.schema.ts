import { z } from 'zod';

export const PASSWORD_MAX_BYTES = 72;

const textEncoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).byteLength;
}

export const loginSchema = z
  .object({
    username: z.string().min(1, '아이디를 입력해 주세요.'),
    password: z
      .string()
      .min(1, '비밀번호를 입력해 주세요.')
      .refine(
        (value) => utf8ByteLength(value) <= PASSWORD_MAX_BYTES,
        `비밀번호는 UTF-8 기준 ${PASSWORD_MAX_BYTES}바이트 이하이어야 합니다.`,
      ),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;
