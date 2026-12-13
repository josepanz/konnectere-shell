import { useMemo } from 'react';
import { useI18n } from '@konnectere/ui';
import type { KonnectereModule } from '@konnectere/contracts';
import { useShell } from '@/shell-context';
import { localizeModule, moduleDisplayName } from './nav-labels';

/** Módulos listos con nombre y navegación en el idioma activo (y con los overrides del operador aplicados). */
export function useLocalizedModules(): KonnectereModule[] {
  const { modules, navLabels } = useShell();
  const { locale, fallbackLocale, overrides } = useI18n();
  return useMemo(
    () =>
      modules.map((module) =>
        localizeModule(module, navLabels, { locale, fallbackLocale, overrides }),
      ),
    [modules, navLabels, locale, fallbackLocale, overrides],
  );
}

/** Nombre visible de un módulo por `id` (para errores y fallos, que no pasan por el contexto del shell). */
export function useModuleName(moduleId: string, displayName?: string): string {
  const { locale, fallbackLocale, overrides } = useI18n();
  return moduleDisplayName(
    { locale, fallbackLocale, overrides },
    moduleId,
    displayName ?? moduleId,
  );
}
