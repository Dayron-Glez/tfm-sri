import { defineConfig } from 'vitest/config';

// Un único Vitest en la raíz para todo el monorepo. Cuando la web tenga tests
// de componentes (jsdom), se separará en `test.projects`.
export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    environment: 'node',
  },
});
