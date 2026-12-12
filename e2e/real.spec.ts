import { expect, test } from '@playwright/test';
import { expectLoggedIn, login } from './helpers';

// Corre sólo con E2E_REAL=true contra compose del platform + auth-bff (proxy de Vite a localhost:3001).
// Usuario demo del seed local: E2E_USER / E2E_PASSWORD.
test('@real login con usuario demo y home con navegación según permisos', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/auth\/login/);
  await login(page, process.env.E2E_USER ?? 'demo', process.env.E2E_PASSWORD ?? 'demo');
  await expectLoggedIn(page);
  await expect(page.getByRole('heading', { name: /Hola,/ })).toBeVisible();
  await page.getByRole('button', { name: /^Menú de / }).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
});
