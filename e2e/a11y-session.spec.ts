import { expect, expectA11y, LABELS, test } from '@konnectere/e2e-kit';

// Red mínima de accesibilidad del kit (lang, title, un único main, alt, nombres accesibles y labels) sobre las pantallas
// propias del shell, y sesión simulada sin IdP (sessionStorage que leen los mocks MSW) con permisos por test.

test.describe('accesibilidad básica', () => {
  test('login: sin problemas básicos de accesibilidad', async ({ page }) => {
    await page.goto('/auth/login');
    await expect(page.getByRole('button', { name: LABELS.login.submit })).toBeVisible();
    await expectA11y(page);
  });

  test('home, acerca de y 404 con sesión: sin problemas básicos de accesibilidad', async ({
    page,
    shell,
    login,
  }) => {
    await login();
    await expect(page.getByRole('heading', { name: /Hola, Usuario Demo/ })).toBeVisible();
    await expectA11y(page);

    await shell.gotoModule('Acerca de', /\/about$/);
    await expect(page.getByTestId('about-version')).not.toBeEmpty();
    await expectA11y(page);

    await page.goto('/no-existe');
    await expect(page.getByText('Página no encontrada')).toBeVisible();
    await expectA11y(page);
  });
});

test.describe('sesión simulada con permisos acotados', () => {
  test.use({ sessionMock: 'msw', sessionPermissions: ['crm:contacts.read'] });

  test('sin login: ve CRM, no Administración ni Contenido, y admin responde 403 propio', async ({
    page,
    shell,
    session,
  }) => {
    await page.goto('/');
    await shell.expectLoggedIn();
    await expect(
      page.getByRole('heading', { name: `Hola, ${session?.displayName}` }),
    ).toBeVisible();
    await expect(shell.nav().getByText('CRM', { exact: true }).first()).toBeVisible();
    await expect(shell.nav().getByText('Administración', { exact: true })).toHaveCount(0);
    await expect(shell.nav().getByText('Contenido', { exact: true })).toHaveCount(0);

    await page.goto('/admin/users');
    await expect(page.getByText('No tenés permisos para ver esta sección')).toBeVisible();
  });
});
