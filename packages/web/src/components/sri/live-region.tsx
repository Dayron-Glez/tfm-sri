// Una sola región viva para toda la web, montada desde el principio. Los
// lectores de pantalla no suelen anunciar una región que aparece ya llena (cada
// estado de una sección era la suya), y varias a la vez se pisan. Los cambios
// de estado se escriben aquí con useAnnounce.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

const AnnounceContext = createContext<(message: string) => void>(() => undefined);

export function LiveRegionProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState({ text: '', count: 0 });
  const announce = useCallback((text: string) => setMessage(({ count }) => ({ text, count: count + 1 })), []);
  return (
    <AnnounceContext value={announce}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {/* Un nodo nuevo en cada aviso: el mismo texto dos veces seguidas también se anuncia. */}
        <span key={message.count}>{message.text}</span>
      </div>
    </AnnounceContext>
  );
}

/** Anuncia un cambio de estado a los lectores de pantalla, sin moverles el foco. */
export function useAnnounce(): (message: string) => void {
  return useContext(AnnounceContext);
}
