import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';
// Estilos de la web anterior, hasta que cada sección se reescriba con el tema nuevo (#148 los borra).
import './legacy.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('No se encuentra el elemento #root');
}

createRoot(root).render(
  <StrictMode>
    {/* La web anterior, aislada del tema nuevo hasta que se reescriba (#148). */}
    <div className="legacy">
      <App />
    </div>
  </StrictMode>,
);
