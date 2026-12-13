import { useT, type TFunction } from '@konnectere/ui';
import { shellMessages } from './messages';

/** Traductor del namespace `shell`. Referencia el catálogo para que se registre aunque el bundler pode módulos. */
export function useShellT(): TFunction {
  return useT(shellMessages.ns);
}
