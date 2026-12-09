import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createQueryClient } from './api/queries.ts';
import { App } from './App.tsx';
import { LiveRegionProvider } from './components/sri/live-region.tsx';
import { Toaster } from './components/ui/sonner.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('No se encuentra el elemento #root');
}

const queryClient = createQueryClient();

// El tema sigue al del sistema hasta que se elige uno; la elección se guarda en
// el navegador. El script de next-themes es para páginas servidas ya pintadas;
// aquí nunca se ejecuta, y como bloque de datos React no avisa por él.
createRoot(root).render(
  <StrictMode>
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      scriptProps={{ type: 'application/json' }}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <LiveRegionProvider>
            <App />
          </LiveRegionProvider>
          <Toaster position="bottom-right" />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
);
