import { expect, test, type Page } from '@playwright/test';
import { expectLoggedIn, login } from './helpers';

// Carga real de un remote de Module Federation en el navegador (ADR 0002): el shell (build con MSW) se configura por
// `window.__KNX_ENV__` (registros de remotes generados en dist-e2e por prepare-dist.mjs), y el remote es el fixture `e2e/remote-fixture`
// servido en :4175 (build real con @module-federation/vite, igual que `build:remote` de los MFEs).

/**
 * Config runtime del shell: `window.__KNX_ENV__` se fija antes de que cargue `env.js` (que ya no puede pisarlo). No se usa
 * `page.route`: MSW registra un service worker y Playwright no intercepta lo que atiende un service worker.
 */
async function configureRemotes(page: Page, registry: string): Promise<void> {
  await page.addInitScript((url) => {
    Object.defineProperty(window, '__KNX_ENV__', {
      configurable: true,
      get: () => ({
        APP_NAME: 'Konnectere',
        MF_ENABLED: 'true',
        REMOTES_URL: url,
        ENVIRONMENT: 'e2e',
      }),
      set: () => undefined,
    });
  }, `/config/${registry}`);
}

test.describe('Module Federation en runtime', () => {
  test('carga el remote, lo integra en la navegación y comparte la sesión', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await configureRemotes(page, 'remotes-up.json');

    await page.goto('/');
    await login(page);
    await expectLoggedIn(page);

    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await nav.getByText('Federado').click();
    await expect(page).toHaveURL(/\/fed-demo$/);
    await expect(page.getByRole('heading', { name: 'Remote federado activo' })).toBeVisible();
    await expect(page.getByTestId('fed-user')).toContainText('Usuario Demo');
    expect(errors).toEqual([]);
  });

  test('con el remote caído el shell arranca y muestra el módulo como no disponible', async ({
    page,
  }) => {
    await configureRemotes(page, 'remotes-down.json');

    await page.goto('/');
    await login(page);
    await expectLoggedIn(page);
    await expect(page.getByRole('heading', { name: /Hola, Usuario Demo/ })).toBeVisible();

    await page.goto('/fed-demo');
    await expect(page.getByText('El módulo «fed-demo» no está disponible')).toBeVisible();
    // El resto del shell sigue operativo.
    await page.goto('/about');
    await expect(page.getByTestId('about-version')).not.toBeEmpty();
  });

  test('un registro de remotes inválido no impide el arranque', async ({ page }) => {
    await configureRemotes(page, 'remotes-invalid.json');
    await page.goto('/');
    await login(page);
    await expectLoggedIn(page);
    await expect(page.getByRole('heading', { name: /Hola, Usuario Demo/ })).toBeVisible();
  });
});
