import { expect, loginWithForm, test } from '@konnectere/e2e-kit';

test.describe('shell con MSW', () => {
  test('login -> home -> navegar -> campana -> logout', async ({ page, shell }) => {
    // 1. Sin sesión, la home redirige al login.
    await page.goto('/');
    await expect(page).toHaveURL(/\/auth\/login/);
    await loginWithForm(page);

    // 2. Home con la navegación del shell. El popup de anuncio al login se cierra en el helper (ver el spec de anuncios).
    await shell.expectLoggedIn();
    await expect(page.getByRole('heading', { name: /Hola, Usuario Demo/ })).toBeVisible();
    await expect(shell.nav().getByText('Inicio')).toBeVisible();

    // 3. Navegar por la sidebar.
    await shell.gotoModule('Acerca de', /\/about$/);
    await expect(page.getByTestId('about-version')).not.toBeEmpty();

    // 4. Paleta de comandos.
    await shell.runCommand('Inicio');
    await expect(page).toHaveURL(/\/$/);

    // 5. Campana de content-web: contador, aviso en vivo (SSE) y lista.
    const bell = shell.notifications();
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
    await shell.logout('Usuario Demo');
    expect((await unsubscribe).postDataJSON()).toEqual({ scope: 'session' });
    await expect(page).toHaveURL(/\/auth\/logged-out/);
    await page.goto('/about');
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('anuncio al login: popup por prioridad, acción interna y no vuelve a mostrarse', async ({
    page,
    shell,
  }) => {
    await page.goto('/auth/login');
    await loginWithForm(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Mantenimiento programado')).toBeVisible();
    await expect(dialog.getByText(/ventana de mantenimiento/)).toBeVisible();
    await dialog.getByRole('link', { name: 'Ver detalle' }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // El tope diario (1) ya se consumió: al recargar no aparece otra vez.
    await page.reload();
    await shell.expectLoggedIn({ announcements: 'keep' });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('preferencias de notificación: desde el menú de usuario, los obligatorios bloqueados', async ({
    page,
    shell,
    login,
  }) => {
    await login();
    await shell.openUserMenu('Usuario Demo');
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

  test('credenciales inválidas muestran error y no inician sesión', async ({ page, shell }) => {
    await page.goto('/auth/login');
    await loginWithForm(page, { password: 'incorrecta' });
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(shell.nav()).toHaveCount(0);
  });

  test('ruta inexistente muestra 404 propio', async ({ page, shell }) => {
    await page.goto('/login');
    await loginWithForm(page);
    await shell.expectLoggedIn();
    await page.goto('/no-existe');
    await expect(page.getByText('Página no encontrada')).toBeVisible();
  });
});
