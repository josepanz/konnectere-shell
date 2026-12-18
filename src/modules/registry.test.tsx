import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@konnectere/contracts';
import { renderShell } from '@/test/render';
import { setSession } from '@/test/auth-mock';
import {
  buildNavigation,
  filterNavigation,
  flattenNavigation,
  permissionIndex,
  requiredPermissionFor,
  validateModules,
} from './compose';
import { registeredModules } from './registry';

vi.mock('@/auth', async () => (await import('@/test/auth-mock')).authMock);

const paths = (granted: Permission[]) =>
  flattenNavigation(filterNavigation(buildNavigation(registeredModules), granted)).map(
    (item) => item.path,
  );
const startsWithSection = (list: string[], section: string) =>
  list.some((path) => path === section || path.startsWith(`${section}/`));

describe('composición con los 4 módulos publicados', () => {
  it('registra auth, admin, crm y content y todos los manifests son válidos', () => {
    const { modules, failures } = validateModules(registeredModules);
    expect(failures).toEqual([]);
    expect(modules.map((m) => m.id)).toEqual(['auth', 'admin', 'crm', 'content']);
    expect(new Set(modules.map((m) => m.basePath)).size).toBe(4);
  });

  it('cada módulo declara navegación y rutas privadas bajo su basePath', () => {
    for (const mod of registeredModules) {
      expect(mod.routes.private?.length ?? 0).toBeGreaterThan(0);
      for (const item of flattenNavigation(mod.navigation)) {
        expect(item.path.startsWith(mod.basePath)).toBe(true);
      }
    }
  });

  it('platform:admin ve la navegación de admin, crm y content', () => {
    const list = paths(['platform:admin']);
    for (const section of ['/admin', '/crm', '/content']) {
      expect(startsWithSection(list, section)).toBe(true);
    }
  });

  it('la navegación de auditoría de admin aparece con admin:audit.read (y sólo con sus permisos)', () => {
    const base = paths(['admin:audit.read']);
    expect(base).toContain('/admin/audit');
    expect(base).not.toContain('/admin/audit/changes');
    expect(base).not.toContain('/admin/audit/integrity');
    const all = paths(['admin:audit.read', 'admin:data-audit.read', 'admin:audit.verify']);
    expect(all).toEqual(
      expect.arrayContaining(['/admin/audit', '/admin/audit/changes', '/admin/audit/integrity']),
    );
    expect(paths(['admin:users.read'])).not.toContain('/admin/audit');
  });

  it('la navegación de Reglas y Ejecuciones de content aparece con content:rules.read', () => {
    const list = paths(['content:rules.read']);
    expect(list).toEqual(expect.arrayContaining(['/content/rules', '/content/emissions']));
    expect(paths(['content:templates.read'])).not.toContain('/content/rules');
    expect(paths(['content:templates.read'])).not.toContain('/content/emissions');
  });

  it('un usuario crm-viewer no ve admin ni content', () => {
    const list = paths(['crm:companies.read', 'crm:contacts.read', 'crm:deals.read']);
    expect(startsWithSection(list, '/crm')).toBe(true);
    expect(startsWithSection(list, '/admin')).toBe(false);
    expect(startsWithSection(list, '/content')).toBe(false);
  });

  it('las rutas con permiso declarado exigen ese permiso', () => {
    const index = permissionIndex(buildNavigation(registeredModules));
    expect(requiredPermissionFor('/admin/users', index)).toMatch(/^admin:/);
    expect(requiredPermissionFor('/crm/contacts', index)).toMatch(/^crm:/);
    expect(requiredPermissionFor('/content/templates', index)).toMatch(/^content:/);
  });

  it('el shell renderiza la navegación real y respeta permisos', async () => {
    setSession(['crm:contacts.read']);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderShell({ modules: [...registeredModules] });
    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' });
    const crmTop = registeredModules.find((m) => m.id === 'crm')?.navigation[0]?.label ?? '';
    const adminTop = registeredModules.find((m) => m.id === 'admin')?.navigation[0]?.label ?? '';
    expect(crmTop).not.toBe('');
    expect(adminTop).not.toBe('');
    expect(within(nav).getByText(crmTop)).toBeInTheDocument();
    expect(within(nav).queryByText(adminTop)).not.toBeInTheDocument();
  });
});

beforeEach(() => setSession(['platform:admin']));
