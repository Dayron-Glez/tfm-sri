/// <reference types="node" />
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// La API del motor (`pnpm api`) solo escucha en la propia máquina; la web la
// usa por este proxy, así que no hace falta CORS (D-96).
const API_URL = process.env['API_URL'] ?? 'http://127.0.0.1:3001';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `@` → src, como esperan los componentes de shadcn. El fichero es ESM: sin __dirname.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: { '/api': API_URL },
  },
});
