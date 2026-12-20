import { expect, setRuntimeEnv, test } from '@konnectere/e2e-kit';
import type { Page } from '@playwright/test';

// Carga real de un remote de Module Federation en el navegador (ADR 0002): el shell (build con MSW) se configura por
// `window.__KNX_ENV__` (registros de remotes generados en dist-e2e por prepare-dist.mjs), y el remote es el fixture `e2e/remote-fixture`
// servido en :4175 (build real con @module-federation/vite, igual que `build:remote` de los MFEs).
// `setRuntimeEnv` fija la config por init script y no con `page.route`: MSW registra un service worker y Playwright no
// intercepta lo que atiende un service worker.

const configureRemotes = (page: Page, registry: string) =>
  setRuntimeEnv(page, {
    APP_NAME: 'Konnectere',
    MF_ENABLED: 'true',
    REMOTES_URL: `/config/${registry}`,
    ENVIRONMENT: 'e2e',
  });

test.describe('Module Federation en runtime', () => {
  test('carga el remote, lo integra en la navegación y comparte la sesión', async ({
    page,
    shell,
    login,
    problems,
  }) => {
    await configureRemotes(page, 'remotes-up.json');

    await page.goto('/');
    await login();

    await shell.gotoModule('Federado', /\/fed-demo$/);
    await expect(page.getByRole('heading', { name: 'Remote federado activo' })).toBeVisible();
    await expect(page.getByTestId('fed-user')).toContainText('Usuario Demo');
    expect(problems.filter((p) => p.startsWith('pageerror:'))).toEqual([]);
  });

  test('con el remote caído el shell arranca y muestra el módulo como no disponible', async ({
    page,
    login,
  }) => {
    await configureRemotes(page, 'remotes-down.json');

    await page.goto('/');
    await login();
    await expect(page.getByRole('heading', { name: /Hola, Usuario Demo/ })).toBeVisible();

    await page.goto('/fed-demo');
    await expect(page.getByText('El módulo «fed-demo» no está disponible')).toBeVisible();
    // El resto del shell sigue operativo.
    await page.goto('/about');
    await expect(page.getByTestId('about-version')).not.toBeEmpty();
  });

  test('un registro de remotes inválido no impide el arranque', async ({ page, login }) => {
    await configureRemotes(page, 'remotes-invalid.json');
    await page.goto('/');
    await login();
    await expect(page.getByRole('heading', { name: /Hola, Usuario Demo/ })).toBeVisible();
  });
});
