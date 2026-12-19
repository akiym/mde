import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: [
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      'packages/*/src/**/*.test.ts',
      'packages/*/src/**/*.test.tsx',
    ],
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['src/**/*.ts', 'src/**/*.tsx', 'packages/*/src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.test.tsx',
        'src/test/**',
        'src/vite-env.d.ts',
        'packages/*/src/**/*.test.ts',
        'packages/*/src/test/**',
      ],
      // Ratchet: raise these as coverage improves. They are set just below the
      // current numbers so an untested addition trips them.
      thresholds: {
        statements: 75,
        branches: 65,
        functions: 74,
        lines: 76,
      },
    },
  },
})
