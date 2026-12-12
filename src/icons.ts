import { registerIcons } from '@konnectere/ui';

/**
 * Íconos adicionales para `NavItem.icon` de los módulos (clave kebab-case -> componente).
 * Deben registrarse antes del primer render. Hoy los módulos usan el set por defecto de la UI.
 */
export function registerShellIcons(): void {
  registerIcons({});
}
