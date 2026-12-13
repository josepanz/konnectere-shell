import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectLoggedIn, login } from './helpers';

// Marca y textos desde la config runtime (spec i18n-marca). `window.__KNX_ENV__` se fija con un init script (ver
// federation.spec.ts: MSW registra un service worker y `page.route` no intercepta lo que éste atiende). Los JSON de marca y de
// overrides los genera prepare-dist.mjs en dist-e2e/config.

async function configure(page: Page, env: Record<string, unknown>): Promise<void> {
  await page.addInitScript((extra) => {
    Object.defineProperty(window, '__KNX_ENV__', {
      configurable: true,
      get: () => ({ APP_NAME: 'Konnectere', ENVIRONMENT: 'e2e', ...extra }),
      set: () => undefined,
    });
  }, env);
}

/** Abre el grupo de la sidebar (si está plegado) y devuelve el ítem hijo. */
async function openItem(nav: Locator, group: string, item: string): Promise<Locator> {
  const target = nav.getByText(item, { exact: true });
  if (!(await target.isVisible()))
    await nav.getByRole('button', { name: group, exact: true }).click();
  return target;
}

const rootBrand = (page: Page) => page.locator('html');

test.describe('marca desde config', () => {
  test('BRAND inline: título, tokens, data-knx-brand y logo', async ({ page }) => {
    await configure(page, {
      BRAND: {
        id: 'inline-co',
        name: 'Inline Co',
        title: 'Inline Portal',
        logoUrl: '/favicon.svg',
        light: { primary: 'oklch(0.5 0.2 30)' },
      },
    });
    await page.goto('/auth/login');
    await expect(rootBrand(page)).toHaveAttribute('data-knx-brand', 'inline-co');
    await expect(page).toHaveTitle('Inline Portal');
    // `<style>` no es visible: se lee su textContent.
    await expect
      .poll(() =>
        page.evaluate(
          () => document.querySelector('style[data-knx-brand-style]')?.textContent ?? '',
        ),
      )
      .toContain('oklch(0.5 0.2 30)');
    await login(page);
    await expectLoggedIn(page);
    const logo = page.locator('[data-slot="brand-logo"]');
    await expect(logo).toContainText('Inline Co');
    await expect(logo.locator('img')).toHaveAttribute('src', '/favicon.svg');
  });

  test('BRAND_URL: descarga el JSON y aplica la marca', async ({ page }) => {
    await configure(page, { BRAND_URL: '/config/brand-acme.json' });
    await page.goto('/auth/login');
    await expect(rootBrand(page)).toHaveAttribute('data-knx-brand', 'acme');
    await expect(page).toHaveTitle('Acme Portal');
  });

  test('si hay BRAND y BRAND_URL gana BRAND', async ({ page }) => {
    await configure(page, {
      BRAND: { id: 'gana-inline', name: 'Inline' },
      BRAND_URL: '/config/brand-acme.json',
    });
    await page.goto('/auth/login');
    await expect(rootBrand(page)).toHaveAttribute('data-knx-brand', 'gana-inline');
  });

  test('marca inválida o inexistente: log y marca por defecto, la app arranca', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await configure(page, { BRAND_URL: '/config/brand-invalid.json' });
    await page.goto('/auth/login');
    await expect(
      page.getByRole('button', { name: /ingresar|iniciar sesión|entrar/i }),
    ).toBeVisible();
    await expect(rootBrand(page)).toHaveAttribute('data-knx-brand', 'default');
    await expect(page).not.toHaveTitle('Evil Portal');
    expect(errors.some((text) => text.includes('marca inválida'))).toBe(true);

    await configure(page, { BRAND_URL: '/config/no-existe.json' });
    await page.goto('/auth/login');
    await expect(rootBrand(page)).toHaveAttribute('data-knx-brand', 'default');
  });
});

test.describe('idioma y overrides', () => {
  test('el menú se re-traduce al cambiar de idioma y la elección persiste', async ({ page }) => {
    await configure(page, { DEFAULT_LOCALE: 'es' });
    await page.goto('/auth/login');
    await login(page);
    await expectLoggedIn(page);
    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(nav.getByText('Inicio')).toBeVisible();
    await expect(await openItem(nav, 'CRM', 'Contactos')).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Administración' })).toBeVisible();

    await page.getByRole('combobox', { name: 'Idioma' }).click();
    await page.getByRole('option', { name: 'English' }).click();
    const navEn = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(navEn.getByText('Home')).toBeVisible();
    await expect(await openItem(navEn, 'CRM', 'Contacts')).toBeVisible();
    await expect(navEn.getByRole('button', { name: 'Administration' })).toBeVisible();
    await expect(navEn.getByText('About')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: /Hello, Usuario Demo/ })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('DEFAULT_LOCALE=en arranca en inglés sin elección guardada', async ({ page }) => {
    await configure(page, { DEFAULT_LOCALE: 'en', SUPPORTED_LOCALES: 'es,en' });
    await page.goto('/auth/login');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('overrides del operador: renombran el menú del módulo y el del shell', async ({ page }) => {
    await configure(page, {
      DEFAULT_LOCALE: 'es',
      I18N_OVERRIDES_URL: '/config/i18n-overrides.json',
    });
    await page.goto('/auth/login');
    await login(page);
    await expectLoggedIn(page);
    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(nav.getByText('Portada')).toBeVisible();
    await expect(await openItem(nav, 'CRM', 'Clientes')).toBeVisible();
    await expect(nav.getByText('Contactos')).toHaveCount(0);

    await page.getByRole('combobox', { name: 'Idioma' }).click();
    await page.getByRole('option', { name: 'English' }).click();
    const navEn = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(await openItem(navEn, 'CRM', 'Customers')).toBeVisible();
  });

  test('overrides inexistentes: se usan los textos base', async ({ page }) => {
    await configure(page, { I18N_OVERRIDES_URL: '/config/no-existe.json', DEFAULT_LOCALE: 'es' });
    await page.goto('/auth/login');
    await login(page);
    await expectLoggedIn(page);
    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(await openItem(nav, 'CRM', 'Contactos')).toBeVisible();
  });
});
