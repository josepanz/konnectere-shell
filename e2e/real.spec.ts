import { expect, test, type Page } from '@playwright/test';
import { expectLoggedIn, login } from './helpers';

// Smoke real del ecosistema (sólo con E2E_REAL=true): shell (build sin mocks en :5173) + auth-bff (3001), admin-bff (3002),
// crm-bff (3003, con seed), content (3004, o el que apunte DEV_PROXY_CONTENT) + Postgres, Redis, Keycloak y Mailpit del
// compose del platform. Usuarios: admin de seed local (E2E_LOCAL_USER/E2E_LOCAL_PASSWORD) y demo.admin / demo.viewer del
// realm de Keycloak (E2E_KC_ADMIN_PASSWORD / E2E_KC_VIEWER_PASSWORD). Todo es DEV-ONLY.
const LOCAL_USER = process.env.E2E_LOCAL_USER ?? 'admin@example.test';
const LOCAL_PASSWORD = process.env.E2E_LOCAL_PASSWORD ?? 'DevOnly-Admin-1234!';
const KC_ADMIN = {
  user: 'demo.admin',
  password: process.env.E2E_KC_ADMIN_PASSWORD ?? 'DevOnly-Admin-1234',
};
const KC_VIEWER = {
  user: 'demo.viewer',
  password: process.env.E2E_KC_VIEWER_PASSWORD ?? 'DevOnly-Viewer-1234',
};

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegación principal' });

/** Login por Keycloak: botón del proveedor, formulario del IdP y vuelta al shell. */
async function loginKeycloak(page: Page, user: string, password: string): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveURL(/\/auth\/login/);
  await page.getByText(/Continuar con Keycloak/).click();
  await page.locator('#username').fill(user);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await expectLoggedIn(page);
}

async function logout(page: Page, displayName: RegExp): Promise<void> {
  await page.getByRole('button', { name: displayName }).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/auth\/(logged-out|login)/);
  await page.goto('/about');
  await expect(page).toHaveURL(/\/auth\/login/);
}

test.describe.configure({ mode: 'serial' });

test.describe('@real ecosistema', () => {
  test('@real login local con el admin del seed: 4 módulos, admin, crm, content, difusión por SSE y logout', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await expect(page).toHaveURL(/\/auth\/login/);
    await login(page, LOCAL_USER, LOCAL_PASSWORD);
    await expectLoggedIn(page);

    // Home: una tarjeta por módulo accesible (auth, admin, crm y content).
    await expect(page.getByRole('heading', { name: /Hola,/ })).toBeVisible();
    for (const label of ['Administración', 'CRM', 'Contenido']) {
      await expect(nav(page).getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText('Autenticación')).toBeVisible();

    // Admin: lista de usuarios con la cuenta de seed.
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible();
    await expect(page.getByText('admin@example.test').first()).toBeVisible();

    // CRM: oportunidades, vista Kanban.
    await page.goto('/crm/deals');
    await expect(page.getByRole('heading', { name: 'Oportunidades' })).toBeVisible();
    await page.getByRole('tab', { name: 'Kanban' }).click();
    await expect(page.getByRole('tab', { name: 'Kanban' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByText('Prospecto').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Nueva oportunidad/ })).toBeVisible();

    // Content: abrir una plantilla y previsualizarla.
    await page.goto('/content/templates');
    await page.getByText('welcome').first().click();
    await page.getByRole('tab', { name: 'Vista previa' }).click();
    await expect(page.getByRole('button', { name: 'Previsualizar' })).toBeVisible();

    // Difusión desde content-web: llega a la campana del shell por SSE (contador + toast).
    const bell = page.getByRole('button', { name: /Notificaciones/ });
    await expect(bell).toBeVisible();
    const title = `Aviso e2e ${Date.now()}`;
    await page.goto('/content/broadcast');
    await page.getByLabel('Título').fill(title);
    await page.getByLabel('Cuerpo').fill('Mensaje de prueba de punta a punta');
    await page.getByRole('textbox', { name: 'Permiso' }).fill('platform:admin');
    await page.getByRole('button', { name: 'Revisar y enviar' }).click();
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(page.getByText('Difusión registrada')).toBeVisible();
    await expect(page.getByText(title).first()).toBeVisible();
    await bell.click();
    await expect(page.getByRole('dialog').getByText(title)).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');

    await logout(page, /^Menú de /);
  });

  test('@real login por Keycloak con demo.admin: ve los 4 módulos y cierra sesión', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await loginKeycloak(page, KC_ADMIN.user, KC_ADMIN.password);
    for (const label of ['Administración', 'CRM', 'Contenido']) {
      await expect(nav(page).getByText(label, { exact: true }).first()).toBeVisible();
    }
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible();
    await logout(page, /^Menú de /);
  });

  test('@real demo.viewer (sólo crm-viewer): no ve admin ni content y crm queda de sólo lectura', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await loginKeycloak(page, KC_VIEWER.user, KC_VIEWER.password);
    await expect(nav(page).getByText('CRM', { exact: true }).first()).toBeVisible();
    await expect(nav(page).getByText('Administración', { exact: true })).toHaveCount(0);
    await expect(nav(page).getByText('Contenido', { exact: true })).toHaveCount(0);

    // Las rutas de admin y content responden 403 propio del shell.
    for (const path of ['/admin/users', '/content/templates']) {
      await page.goto(path);
      await expect(
        page.getByText('No tenés permisos para ver esta sección', { exact: false }),
      ).toBeVisible();
    }

    // CRM sin acciones de escritura.
    await page.goto('/crm/deals');
    await expect(page.getByRole('heading', { name: 'Oportunidades' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Kanban' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Nueva oportunidad/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
    await page.goto('/crm/contacts');
    await expect(page.getByRole('button', { name: /Nuevo contacto/ })).toHaveCount(0);
    await logout(page, /^Menú de /);
  });
});
