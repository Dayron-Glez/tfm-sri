// Límite de error de cada sección: si una sección falla al pintarse, se ve su
// error con «Reintentar» y la barra, la cabecera y las demás secciones siguen
// funcionando. Los fallos de la API no llegan aquí: los pinta QueryView.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from './state-view';

interface SectionBoundaryProps {
  /** Al cambiar (otra sección, otro edificio…), se vuelve a intentar. */
  resetKey: string;
  children: ReactNode;
}

interface SectionBoundaryState {
  error: Error | null;
  resetKey: string;
}

export class SectionBoundary extends Component<SectionBoundaryProps, SectionBoundaryState> {
  override state: SectionBoundaryState = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<SectionBoundaryState> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(
    props: SectionBoundaryProps,
    state: SectionBoundaryState,
  ): Partial<SectionBoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[web] una sección falló al pintarse', error, info.componentStack);
  }

  override render() {
    if (this.state.error === null) return this.props.children;
    return <ErrorState error={this.state.error} retrying={false} onRetry={() => this.setState({ error: null })} />;
  }
}
