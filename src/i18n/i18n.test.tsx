import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineModule, type KonnectereModule } from '@konnectere/contracts';
import { defineMessages } from '@konnectere/ui';
import { renderShell } from '@/test/render';
import { setSession } from '@/test/auth-mock';
import { indexNavLabels, lookupText, moduleDisplayName } from './nav-labels';
import { shellMessages, shellText } from './messages';

vi.mock('@/auth', async () => (await import('@/test/auth-mock')).authMock);

// Catálogo del módulo de prueba (namespace = id del módulo, como hacen los MFE reales).
defineMessages('tienda', {
  es: { 'nav.products': 'Productos', 'nav.orders': 'Pedidos', 'products.title': 'Productos' },
  en: { 'nav.products': 'Products', 'nav.orders': 'Orders', 'products.title': 'Products' },
});

/** Se arma como los manifests reales: el label sale resuelto del catálogo en el idioma inicial. */
function makeShop(locale: string): KonnectereModule {
  const text = (key: string) => shopText(locale, key);
  return defineModule({
    id: 'tienda',
    displayName: 'Tienda',
    version: '1.0.0',
    basePath: '/tienda',
    navigation: [
      { id: 'products', label: text('nav.products'), path: '/tienda/products', order: 10 },
      { id: 'orders', label: text('nav.orders'), path: '/tienda/orders', order: 20 },
    ],
    routes: { private: [{ path: '/tienda/products', element: <h1>Lista</h1> }] },
  });
}

function shopText(locale: string, key: string): string {
  const catalog = defineMessages('tienda', {}).messages;
  return catalog[locale]?.[key] ?? catalog.es?.[key] ?? key;
}

describe('catálogo del shell', () => {
  it('es y en tienen las mismas claves y placeholders, y ningún texto vacío', () => {
    const { es, en } = shellMessages.messages;
    expect(Object.keys(en ?? {}).sort()).toEqual(Object.keys(es ?? {}).sort());
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [key, text] of Object.entries(es ?? {})) {
      expect(text.trim(), key).not.toBe('');
      expect(en?.[key]?.trim(), key).toBeTruthy();
      expect(placeholders(en?.[key] ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('shellText traduce, interpola y cae en es', () => {
    expect(shellText('en', 'nav.home')).toBe('Home');
    expect(shellText('en-US', 'home.greeting', { name: 'Ada' })).toBe('Hello, Ada');
    expect(shellText('pt', 'nav.home')).toBe('Inicio');
    expect(shellText('es', 'no.existe')).toBe('no.existe');
  });
});

describe('re-traducción de la navegación', () => {
  beforeEach(() => {
    setSession([]);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('indexNavLabels recupera la clave del catálogo desde el label resuelto', () => {
    const index = indexNavLabels([makeShop('en')], 'en');
    expect(index.get('tienda\u0000products')).toEqual({ ns: 'tienda', key: 'nav.products' });
    const unknown = defineModule({
      id: 'otro',
      displayName: 'Otro',
      version: '1.0.0',
      basePath: '/otro',
      navigation: [{ id: 'x', label: 'Texto libre', path: '/otro' }],
      routes: { private: [] },
    });
    expect(indexNavLabels([unknown], 'es').size).toBe(0);
  });

  it('lookupText aplica override > catálogo, con idioma base y respaldo', () => {
    const base = { locale: 'en', fallbackLocale: 'es', overrides: {} };
    expect(lookupText(base, 'tienda', 'nav.orders')).toBe('Orders');
    expect(lookupText({ ...base, locale: 'en-GB' }, 'tienda', 'nav.orders')).toBe('Orders');
    expect(lookupText({ ...base, locale: 'pt' }, 'tienda', 'nav.orders')).toBe('Pedidos');
    expect(
      lookupText(
        { ...base, overrides: { en: { tienda: { 'nav.orders': 'Sales' } } } },
        'tienda',
        'nav.orders',
      ),
    ).toBe('Sales');
    expect(lookupText(base, 'tienda', 'nope')).toBeUndefined();
  });

  it('moduleDisplayName: override shell.modules.<id>, catálogo del shell o el manifest', () => {
    const ctx = { locale: 'en', fallbackLocale: 'es', overrides: {} };
    expect(moduleDisplayName(ctx, 'crm', 'CRM')).toBe('CRM');
    expect(moduleDisplayName(ctx, 'admin', 'Administración')).toBe('Administration');
    expect(moduleDisplayName(ctx, 'tienda', 'Tienda')).toBe('Tienda');
    expect(
      moduleDisplayName(
        { ...ctx, overrides: { en: { shell: { 'modules.tienda': 'Shop' } } } },
        'tienda',
        'Tienda',
      ),
    ).toBe('Shop');
  });

  it('en inglés traduce el menú del shell, el de los módulos y las tarjetas de la home', async () => {
    renderShell({ modules: [makeShop('en')], locale: 'en' });
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByText('Home')).toBeInTheDocument();
    expect(within(nav).getByText('Products')).toBeInTheDocument();
    expect(within(nav).getByText('About')).toBeInTheDocument();
    expect(screen.getByText('Hello, Ada Test')).toBeInTheDocument();
  });

  it('al cambiar de idioma con el LocaleSwitcher la navegación se re-traduce', async () => {
    const user = userEvent.setup();
    renderShell({ modules: [makeShop('es')], locale: 'es' });
    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).getByText('Productos')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Idioma' }));
    await user.click(await screen.findByRole('option', { name: 'English' }));
    const navEn = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(navEn).getByText('Products')).toBeInTheDocument();
    expect(within(navEn).getByText('Orders')).toBeInTheDocument();
    expect(within(navEn).getByText('Home')).toBeInTheDocument();
    expect(within(navEn).queryByText('Productos')).not.toBeInTheDocument();
  });

  it('los overrides del operador renombran labels, textos del shell y nombres de módulo', async () => {
    renderShell({
      modules: [makeShop('es')],
      overrides: {
        es: {
          tienda: { 'nav.products': 'Artículos' },
          shell: { 'nav.home': 'Portada', 'modules.tienda': 'Mi tienda' },
        },
      },
    });
    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).getByText('Artículos')).toBeInTheDocument();
    expect(within(nav).getByText('Portada')).toBeInTheDocument();
    expect(within(nav).getByText('Pedidos')).toBeInTheDocument();
    expect(
      within(await screen.findByTestId('module-card-tienda')).getByText('Mi tienda'),
    ).toBeInTheDocument();
  });

  it('el aviso de módulo caído y la página 404 salen en el idioma activo', async () => {
    renderShell({
      modules: [],
      failures: [{ id: 'crm', reason: 'remote', message: 'caído' }],
      locale: 'en',
      path: '/nada',
    });
    expect(await screen.findByText('Page not found')).toBeInTheDocument();
  });
});
