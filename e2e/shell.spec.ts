import { expect, test } from '@playwright/test';
import { expectLoggedIn, login } from './helpers';

test.describe('shell con MSW', () => {
  test('login -> home -> navegar -> campana -> logout', async ({ page }) => {
    // 1. Sin sesión, la home redirige al login.
    await page.goto('/');
    await expect(page).toHaveURL(/\/auth\/login/);
    await login(page);

    // 2. Home con la navegación del shell.
    await expectLoggedIn(page);
    await expect(page.getByRole('heading', { name: /Hola, Usuario Demo/ })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(nav.getByText('Inicio')).toBeVisible();

    // 3. Navegar por la sidebar.
    await nav.getByText('Acerca de').click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByTestId('about-Versión')).not.toBeEmpty();

    // 4. Paleta de comandos.
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog').getByText('Inicio').click();
    await expect(page).toHaveURL(/\/$/);

    // 5. Centro de notificaciones: contador, toast en vivo (SSE) y panel.
    const bell = page.getByRole('button', { name: /Notificaciones/ });
    await expect(bell).toBeVisible();
    await expect(page.getByText('Nueva alerta en vivo').first()).toBeVisible();
    await bell.click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByText('Bienvenido')).toBeVisible();
    await panel.getByRole('button', { name: 'Marcar todas como leídas' }).click();
    await expect(panel.locator('[data-unread]')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 6. Logout.
    await page.getByRole('button', { name: /Menú de Usuario Demo/ }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/auth\/logged-out/);
    await page.goto('/about');
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('credenciales inválidas muestran error y no inician sesión', async ({ page }) => {
    await page.goto('/auth/login');
    await login(page, 'demo', 'incorrecta');
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toHaveCount(0);
  });

  test('ruta inexistente muestra 404 propio', async ({ page }) => {
    await page.goto('/login');
    await login(page);
    await expectLoggedIn(page);
    await page.goto('/no-existe');
    await expect(page.getByText('Página no encontrada')).toBeVisible();
  });
});
