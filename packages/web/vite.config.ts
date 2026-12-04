import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// La API del motor (`pnpm api`) solo escucha en la propia máquina; la web la
// usa por este proxy, así que no hace falta CORS (D-96).
const API_URL = process.env['API_URL'] ?? 'http://127.0.0.1:3001';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': API_URL },
  },
});
