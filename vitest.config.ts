import { defineConfig } from 'vitest/config';

// Un único Vitest en la raíz para todo el monorepo. Cuando la web tenga tests
// de componentes (jsdom), se separará en `test.projects`.
export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    environment: 'node',
    // `pnpm test:coverage`: los KPIs son funciones puras y se exige que estén
    // cubiertos (fase 3, criterio 2). La CI lo comprueba.
    coverage: {
      provider: 'v8',
      include: ['packages/engine/src/kpi/**/*.ts'],
      exclude: ['**/*.test.ts', '**/test-*.ts'],
      reporter: ['text'],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
