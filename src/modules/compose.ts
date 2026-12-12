import {
  hasPermission,
  moduleSchema,
  type KonnectereModule,
  type NavItem,
  type Permission,
} from '@konnectere/contracts';
import { prepareNavItems } from '@konnectere/ui';
import { trimTrailingSlashes } from '@/lib/path';
import type { ComposedModules, ModuleFailure } from './types';

function describeIssues(error: {
  issues: readonly { path: PropertyKey[]; message: string }[];
}): string {
  return error.issues
    .map((issue) => `${issue.path.map(String).join('.') || 'manifest'}: ${issue.message}`)
    .join('; ');
}

function idOf(candidate: unknown): { id: string; displayName?: string } {
  if (typeof candidate === 'object' && candidate !== null) {
    const record = candidate as Record<string, unknown>;
    const id = typeof record.id === 'string' && record.id ? record.id : 'desconocido';
    return typeof record.displayName === 'string'
      ? { id, displayName: record.displayName }
      : { id };
  }
  return { id: 'desconocido' };
}

/**
 * Valida cada manifest con el esquema del contrato y descarta los inválidos o con `id`/`basePath`
 * duplicados. Un módulo roto nunca impide el arranque del shell: se reporta como `ModuleFailure`.
 */
export function validateModules(candidates: readonly unknown[]): ComposedModules {
  const modules: KonnectereModule[] = [];
  const failures: ModuleFailure[] = [];
  const ids = new Set<string>();
  const basePaths = new Set<string>();
  for (const candidate of candidates) {
    const result = moduleSchema.safeParse(candidate);
    if (!result.success) {
      failures.push({
        ...idOf(candidate),
        reason: 'invalid',
        message: describeIssues(result.error),
      });
      continue;
    }
    const manifest = candidate as KonnectereModule;
    if (ids.has(manifest.id) || basePaths.has(manifest.basePath)) {
      failures.push({
        id: manifest.id,
        displayName: manifest.displayName,
        reason: 'invalid',
        message: ids.has(manifest.id)
          ? `id duplicado: ${manifest.id}`
          : `basePath duplicado: ${manifest.basePath}`,
      });
      continue;
    }
    ids.add(manifest.id);
    basePaths.add(manifest.basePath);
    modules.push(manifest);
  }
  return { modules, failures };
}

/** Une la navegación de todos los módulos, ordenada por `order` (estable; sin `order` al final). */
export function buildNavigation(modules: readonly KonnectereModule[]): NavItem[] {
  return prepareNavItems(modules.flatMap((module) => module.navigation));
}

export function filterNavigation(
  items: readonly NavItem[],
  granted: readonly Permission[],
): NavItem[] {
  return prepareNavItems(items, (item) => hasPermission(granted, item.permission));
}

/** Aplana la navegación (padres e hijos) para la paleta de comandos. */
export function flattenNavigation(items: readonly NavItem[]): NavItem[] {
  return items.flatMap((item) => [item, ...flattenNavigation(item.children ?? [])]);
}

/** Índice `path -> permiso` declarado en los NavItem de todos los módulos. */
export function permissionIndex(items: readonly NavItem[]): Map<string, NavItem['permission']> {
  const index = new Map<string, NavItem['permission']>();
  for (const item of flattenNavigation(items)) {
    if (item.permission !== undefined) index.set(item.path, item.permission);
  }
  return index;
}

/** Permiso requerido para una ruta: el del NavItem de mayor prefijo que la contiene. */
export function requiredPermissionFor(
  fullPath: string,
  index: ReadonlyMap<string, NavItem['permission']>,
): NavItem['permission'] {
  let best: string | undefined;
  for (const path of index.keys()) {
    const matches =
      fullPath === path || fullPath.startsWith(path.endsWith('/') ? path : `${path}/`);
    if (matches && (best === undefined || path.length > best.length)) best = path;
  }
  return best === undefined ? undefined : index.get(best);
}

/** Resuelve la ruta absoluta de una ruta de primer nivel de un módulo (relativas cuelgan de `basePath`). */
export function absoluteRoutePath(basePath: string, path: string | undefined): string {
  if (path === undefined || path === '') return basePath;
  if (path.startsWith('/')) return path;
  return `${trimTrailingSlashes(basePath)}/${path}`;
}
