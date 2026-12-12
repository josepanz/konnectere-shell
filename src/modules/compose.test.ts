import { describe, expect, it } from 'vitest';
import type { KonnectereModule, NavItem } from '@konnectere/contracts';
import {
  absoluteRoutePath,
  buildNavigation,
  filterNavigation,
  flattenNavigation,
  permissionIndex,
  requiredPermissionFor,
  validateModules,
} from './compose';

const mod = (overrides: Partial<KonnectereModule> = {}): KonnectereModule => ({
  id: 'crm',
  displayName: 'CRM',
  version: '1.0.0',
  basePath: '/crm',
  navigation: [],
  routes: { private: [] },
  ...overrides,
});

describe('validateModules', () => {
  it('acepta manifests válidos', () => {
    const result = validateModules([mod(), mod({ id: 'admin', basePath: '/admin' })]);
    expect(result.modules.map((m) => m.id)).toEqual(['crm', 'admin']);
    expect(result.failures).toEqual([]);
  });

  it('descarta un manifest inválido sin romper a los demás', () => {
    const result = validateModules([
      mod(),
      {
        id: 'Roto',
        displayName: 'Roto',
        version: 'x',
        basePath: 'sin-barra',
        navigation: 1,
        routes: {},
      },
      42,
    ]);
    expect(result.modules).toHaveLength(1);
    expect(result.failures).toHaveLength(2);
    expect(result.failures[0]).toMatchObject({
      id: 'Roto',
      displayName: 'Roto',
      reason: 'invalid',
    });
    expect(result.failures[0]?.message).toMatch(/version|basePath|id/);
    expect(result.failures[1]).toMatchObject({ id: 'desconocido', reason: 'invalid' });
  });

  it('rechaza id y basePath duplicados', () => {
    const result = validateModules([
      mod(),
      mod({ basePath: '/otro' }),
      mod({ id: 'otro', basePath: '/crm' }),
    ]);
    expect(result.modules).toHaveLength(1);
    expect(result.failures.map((f) => f.message)).toEqual([
      'id duplicado: crm',
      'basePath duplicado: /crm',
    ]);
  });

  it('rechaza permisos de navegación con formato inválido', () => {
    const bad = { ...mod(), navigation: [{ id: 'a', label: 'A', path: '/a', permission: 'mal' }] };
    expect(validateModules([bad]).failures).toHaveLength(1);
  });
});

describe('navegación', () => {
  const nav = (id: string, extra: Partial<NavItem> = {}): NavItem => ({
    id,
    label: id,
    path: `/${id}`,
    ...extra,
  });
  const modules = [
    mod({ navigation: [nav('b', { order: 20 }), nav('sin-orden')] }),
    mod({
      id: 'admin',
      basePath: '/admin',
      navigation: [
        nav('a', { order: 10 }),
        nav('secreto', { order: 30, permission: 'admin:users.read' }),
        nav('grupo', {
          order: 40,
          children: [nav('hijo', { permission: 'admin:roles.read' })],
        }),
      ],
    }),
  ];

  it('une y ordena por order, sin order al final', () => {
    expect(buildNavigation(modules).map((i) => i.id)).toEqual([
      'a',
      'b',
      'secreto',
      'grupo',
      'sin-orden',
    ]);
  });

  it('filtra por permisos y respeta platform:admin', () => {
    const merged = buildNavigation(modules);
    expect(filterNavigation(merged, []).map((i) => i.id)).toEqual(['a', 'b', 'sin-orden']);
    expect(filterNavigation(merged, ['admin:users.read']).map((i) => i.id)).toEqual([
      'a',
      'b',
      'secreto',
      'sin-orden',
    ]);
    expect(filterNavigation(merged, ['platform:admin']).map((i) => i.id)).toEqual([
      'a',
      'b',
      'secreto',
      'grupo',
      'sin-orden',
    ]);
  });

  it('aplana la navegación incluyendo hijos', () => {
    expect(flattenNavigation(buildNavigation(modules)).map((i) => i.id)).toContain('hijo');
  });

  it('resuelve el permiso por prefijo más largo', () => {
    const index = permissionIndex([
      nav('crm', { path: '/crm', permission: 'crm:app.access' }),
      nav('contacts', { path: '/crm/contacts', permission: 'crm:contacts.read' }),
      nav('libre', { path: '/libre' }),
    ]);
    expect(requiredPermissionFor('/crm/contacts/42', index)).toBe('crm:contacts.read');
    expect(requiredPermissionFor('/crm/otro', index)).toBe('crm:app.access');
    expect(requiredPermissionFor('/crmx', index)).toBeUndefined();
    expect(requiredPermissionFor('/libre', index)).toBeUndefined();
  });
});

describe('absoluteRoutePath', () => {
  it('cuelga rutas relativas de basePath', () => {
    expect(absoluteRoutePath('/crm', 'contacts')).toBe('/crm/contacts');
    expect(absoluteRoutePath('/crm/', 'contacts')).toBe('/crm/contacts');
    expect(absoluteRoutePath('/crm', '/login')).toBe('/login');
    expect(absoluteRoutePath('/crm', undefined)).toBe('/crm');
    expect(absoluteRoutePath('/crm', '')).toBe('/crm');
  });
});
