import { expect, test } from '@playwright/test';
import { expectLoggedIn, login } from './helpers';

test.describe('shell con MSW', () => {
  test('login -> home -> navegar -> campana -> logout', async ({ page }) => {
    // 1. Sin sesión, la home redirige al login.
    await page.goto('/');
    await expect(page).toHaveURL(/\/auth\/login/);
    await login(page);

    // 2. Home con la navegación del shell. El popup de anuncio al login se cierra en el helper (ver el spec de anuncios).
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

    // 5. Campana de content-web: contador, aviso en vivo (SSE) y lista.
    const bell = page.getByRole('button', { name: /Notificaciones/ });
    await expect(bell).toBeVisible();
    await expect(page.getByText('Nueva alerta en vivo').first()).toBeVisible();
    await bell.click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByText('Bienvenido')).toBeVisible();
    await panel.getByRole('button', { name: 'Marcar todas como leídas' }).click();
    await expect(page.getByRole('button', { name: 'Notificaciones', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    // 6. Logout: antes de destruir la sesión se piden las bajas de push (scope session).
    const unsubscribe = page.waitForRequest(
      (req) => req.url().endsWith('/push/subscriptions/unsubscribe') && req.method() === 'POST',
    );
    await page.getByRole('button', { name: /Menú de Usuario Demo/ }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
    expect((await unsubscribe).postDataJSON()).toEqual({ scope: 'session' });
    await expect(page).toHaveURL(/\/auth\/logged-out/);
    await page.goto('/about');
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('anuncio al login: popup por prioridad, acción interna y no vuelve a mostrarse', async ({
    page,
  }) => {
    await page.goto('/auth/login');
    await login(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Mantenimiento programado')).toBeVisible();
    await expect(dialog.getByText(/ventana de mantenimiento/)).toBeVisible();
    await dialog.getByRole('link', { name: 'Ver detalle' }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // El tope diario (1) ya se consumió: al recargar no aparece otra vez.
    await page.reload();
    await expectLoggedIn(page, { announcements: 'keep' });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('preferencias de notificación: desde el menú de usuario, los obligatorios bloqueados', async ({
    page,
  }) => {
    await page.goto('/auth/login');
    await login(page);
    await expectLoggedIn(page);
    await page.getByRole('button', { name: /Menú de Usuario Demo/ }).click();
    await page.getByRole('menuitem', { name: 'Preferencias de notificaciones' }).click();
    await expect(page).toHaveURL(/\/notifications\/preferences$/);
    await expect(
      page.getByRole('heading', { name: 'Preferencias de notificaciones' }),
    ).toBeVisible();
    const email = page.getByRole('checkbox', { name: /Pedido enviado · Correo/i });
    await expect(email).toBeChecked();
    await email.click();
    await expect(email).not.toBeChecked();
    await expect(
      page.getByRole('checkbox', { name: /dispositivo nuevo · Correo/i }),
    ).toBeDisabled();
    // persistió en el servidor (mock): al recargar sigue desactivado
    await page.reload();
    await expect(
      page.getByRole('checkbox', { name: /Pedido enviado · Correo/i }),
    ).not.toBeChecked();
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
