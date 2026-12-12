import type { KonnectereModule } from '@konnectere/contracts';

/** Módulo que no pudo cargarse o validarse. El shell sigue funcionando sin él. */
export interface ModuleFailure {
  id: string;
  displayName?: string;
  /** Origen del fallo: manifest inválido, error de `init`, remote caído o registro ilegible. */
  reason: 'invalid' | 'init' | 'remote' | 'registry';
  message: string;
}

export interface ComposedModules {
  modules: KonnectereModule[];
  failures: ModuleFailure[];
}
