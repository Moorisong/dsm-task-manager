import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      'server-only': path.resolve(__dirname, 'tests/support/empty.ts'),
      'next/server': path.resolve(__dirname, 'node_modules/next/server.js'),
    },
  },
  test: {
    server: {
      deps: {
        inline: ['next-auth'],
      },
    },
    globals: true,
    environment: 'node',
    // 통합 테스트가 사용하는 공용 테스트 DB의 TRUNCATE 경쟁을 방지한다.
    fileParallelism: false,
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    hookTimeout: 30_000,
    testTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
    },
  },
});
