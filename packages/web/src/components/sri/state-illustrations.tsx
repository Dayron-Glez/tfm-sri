// Ilustraciones de los estados (tablero «Estado» del lienzo), con los tokens
// del tema: se ven igual de bien en claro y en oscuro. Son decorativas: el
// título y el texto del estado dicen lo mismo.
import type { ReactNode } from 'react';

function Illustration({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 180 132" className="h-auto w-44" aria-hidden="true" focusable="false">
      <ellipse cx="90" cy="120" rx="72" ry="7" className="fill-muted" />
      {children}
    </svg>
  );
}

/** El enchufe desconectado del motor. */
export function ApiDownIllustration() {
  return (
    <Illustration>
      <rect x="104" y="30" width="58" height="74" rx="12" className="fill-card stroke-border" strokeWidth="2" />
      <rect x="115" y="43" width="36" height="8" rx="4" className="fill-muted" />
      <rect x="115" y="57" width="36" height="8" rx="4" className="fill-muted" />
      <circle cx="121" cy="86" r="6" className="fill-destructive/15" />
      <circle cx="121" cy="86" r="3" className="fill-destructive-mark" />
      <rect x="96" y="70" width="10" height="22" rx="3" className="fill-primary dark:fill-muted-foreground" />
      <path
        d="M8 100 C 30 100, 28 81, 48 81"
        className="fill-none stroke-primary dark:stroke-muted-foreground"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="46" y="70" width="24" height="22" rx="6" className="fill-primary dark:fill-muted-foreground" />
      <path
        d="M70 76h9 M70 86h9"
        className="fill-none stroke-primary dark:stroke-muted-foreground"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M85 64l3 5 M92 62l-1 6 M87 98l4-4"
        className="fill-none stroke-destructive"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </Illustration>
  );
}

/** Una ventana con la gráfica rota. */
export function ErrorIllustration() {
  return (
    <Illustration>
      <rect x="28" y="18" width="124" height="90" rx="12" className="fill-card stroke-border" strokeWidth="2" />
      <path d="M29 36h122" className="stroke-border" strokeWidth="2" />
      <circle cx="41" cy="27" r="3" className="fill-muted" />
      <circle cx="51" cy="27" r="3" className="fill-muted" />
      <circle cx="61" cy="27" r="3" className="fill-muted" />
      <path
        d="M44 90 L62 74 L78 82 M96 66 L112 54 L134 62"
        className="fill-none stroke-muted-foreground/50"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M84 72l6-5 M85 82l7 2"
        className="fill-none stroke-destructive"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="144" cy="98" r="18" className="fill-destructive/15" />
      <path d="M144 88l9 16h-18z" className="fill-none stroke-destructive" strokeWidth="2.5" strokeLinejoin="round" />
      <path
        d="M144 94v4 M144 101v.5"
        className="fill-none stroke-destructive"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </Illustration>
  );
}

/** El escalón esperado (chart-1) y los puntos inferidos (chart-2) que van llegando, con un reloj. */
export function LongTaskIllustration() {
  return (
    <Illustration>
      <rect x="26" y="26" width="128" height="84" rx="12" className="fill-card stroke-border" strokeWidth="2" />
      <path d="M40 92 H140" className="stroke-border" strokeWidth="2" />
      <path
        d="M40 82 H66 V64 H104 V82 H140"
        className="fill-none stroke-chart-1"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <circle cx="52" cy="82" r="5" className="fill-chart-2" />
      <circle cx="72" cy="64" r="5" className="fill-chart-2" />
      <circle cx="92" cy="64" r="5" className="fill-chart-2" />
      <circle cx="112" cy="82" r="5" className="fill-none stroke-chart-2" strokeWidth="2.5" strokeDasharray="3 3" />
      <circle
        cx="130"
        cy="82"
        r="5"
        className="fill-none stroke-muted-foreground/40"
        strokeWidth="2.5"
        strokeDasharray="3 3"
      />
      <circle cx="146" cy="30" r="20" className="fill-primary/10 dark:fill-muted" />
      <path
        d="M146 18v12l8 4"
        className="fill-none stroke-primary dark:stroke-muted-foreground"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </Illustration>
  );
}

/** Una barra de progreso detenida. */
export function CancelledIllustration() {
  return (
    <Illustration>
      <rect x="26" y="52" width="128" height="14" rx="7" className="fill-muted" />
      <rect x="26" y="52" width="58" height="14" rx="7" className="fill-muted-foreground/40" />
      <circle cx="118" cy="40" r="22" className="fill-card stroke-muted-foreground" strokeWidth="4" />
      <rect x="110" y="32" width="16" height="16" rx="3" className="fill-muted-foreground" />
      <path
        d="M48 90h84 M60 102h60"
        className="fill-none stroke-muted-foreground/50"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </Illustration>
  );
}
