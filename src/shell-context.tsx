import { createContext, useContext, type ReactNode } from 'react';
import type { EventBus, HttpClient, KonnectereModule } from '@konnectere/contracts';
import type { AppEnv } from '@/config/env';
import type { NavLabelIndex } from '@/i18n/nav-labels';
import type { ModuleFailure } from '@/modules/types';

export interface ShellContextValue {
  env: AppEnv;
  modules: readonly KonnectereModule[];
  failures: readonly ModuleFailure[];
  events: EventBus;
  /** Cliente HTTP del BFF de contenido (notificaciones). */
  contentHttp: HttpClient;
  /** De qué clave de catálogo sale cada label de navegación (para re-traducirla al cambiar de idioma). */
  navLabels: NavLabelIndex;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({
  value,
  children,
}: {
  value: ShellContextValue;
  children: ReactNode;
}) {
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell requiere <ShellProvider>');
  return value;
}
