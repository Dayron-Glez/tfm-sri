import { ThemeProvider } from 'next-themes';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { Toaster } from './components/ui/sonner.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';
import './styles.css';
// Estilos de la web anterior, hasta que cada sección se reescriba con el tema nuevo (#148 los borra).
import './legacy.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('No se encuentra el elemento #root');
}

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
      <TooltipProvider>
        {/* La web anterior, aislada del tema nuevo hasta que se reescriba (#148). */}
        <div className="legacy">
          <App />
        </div>
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
);
