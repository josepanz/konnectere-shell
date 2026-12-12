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

/** Errores de consola y respuestas 5xx del ecosistema; el 401 de `GET /session` antes de iniciar sesión es esperado. */
function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !/status of 401/.test(message.text()))
      problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500) problems.push(`http ${response.status()}: ${response.url()}`);
  });
  return problems;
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

  test('@real operaciones principales: CRM (empresa, contacto, oportunidad) y content (plantilla) sin errores de consola', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const problems = collectProblems(page);
    const stamp = Date.now();
    await page.goto('/');
    await login(page, LOCAL_USER, LOCAL_PASSWORD);
    await expectLoggedIn(page);

    // CRM: crear empresa.
    const company = `Empresa e2e ${stamp}`;
    await page.goto('/crm/companies');
    await page
      .getByRole('button', { name: /Nueva empresa/ })
      .first()
      .click();
    await page.getByRole('dialog').getByLabel('Nombre').fill(company);
    await page.getByRole('dialog').getByLabel('Ciudad').fill('Asunción');
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(company).first()).toBeVisible();

    // CRM: crear contacto.
    const contact = `Contacto e2e ${stamp}`;
    await page.goto('/crm/contacts');
    await page
      .getByRole('button', { name: /Nuevo contacto/ })
      .first()
      .click();
    await page.getByRole('dialog').getByLabel('Nombre').fill(contact);
    await page.getByRole('dialog').getByLabel('Correo').fill(`e2e.${stamp}@example.test`);
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(contact).first()).toBeVisible();

    // CRM: crear oportunidad (aparece en el kanban).
    const deal = `Oportunidad e2e ${stamp}`;
    await page.goto('/crm/deals');
    await page
      .getByRole('button', { name: /Nueva oportunidad/ })
      .first()
      .click();
    await page.getByRole('dialog').getByLabel('Título').fill(deal);
    await page.getByRole('dialog').getByLabel('Monto').fill('1500');
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(deal).first()).toBeVisible();

    // Content: crear plantilla y verla listada.
    const key = `e2e-${stamp}`;
    await page.goto('/content/templates/new');
    await page.getByLabel('Clave').fill(key);
    await page.getByLabel('Idioma').fill('es');
    await page.getByLabel('Asunto').fill('Asunto e2e');
    await page.getByLabel('Cuerpo HTML').fill('<p>Hola {{name}}</p>');
    await page.getByLabel('Cuerpo de texto').fill('Hola {{name}}');
    await page.getByRole('button', { name: 'Crear plantilla' }).click();
    await page.goto('/content/templates');
    await expect(page.getByText(key).first()).toBeVisible();

    expect(problems).toEqual([]);
  });

  // Requiere admin-bff con IDENTITY_ADMIN_ADAPTER=keycloak (el .env.template usa konnectere-auth): crea el rol desde la UI
  // y lo comprueba contra la Admin API de Keycloak. El token y la API usan la MISMA base URL (la audiencia del token lleva el host).
  test('@real admin-web crea un rol contra Keycloak real y la Admin API lo confirma', async ({
    page,
    request,
  }) => {
    // eslint-disable-next-line sonarjs/no-skipped-tests -- omisión condicional por entorno, no un test deshabilitado
    test.skip(
      process.env.E2E_ADMIN_IDENTITY !== 'keycloak',
      'definir E2E_ADMIN_IDENTITY=keycloak con admin-bff en modo keycloak',
    );
    test.setTimeout(90_000);
    const problems = collectProblems(page);
    const role = `e2e-role-${Date.now()}`;
    await loginKeycloak(page, KC_ADMIN.user, KC_ADMIN.password);
    await page.goto('/admin/roles');
    await page.getByRole('button', { name: /Nuevo rol/ }).click();
    await page.getByRole('dialog').getByLabel('Nombre').fill(role);
    await page.getByRole('dialog').getByLabel('Descripción').fill('Creado por el e2e real');
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(role).first()).toBeVisible();

    const kc = process.env.E2E_KC_BASE_URL ?? 'http://localhost:8081';
    const token = await request.post(`${kc}/realms/konnectere/protocol/openid-connect/token`, {
      form: {
        grant_type: 'client_credentials',
        client_id: 'konnectere-admin-bff',
        client_secret:
          process.env.E2E_KC_ADMIN_CLIENT_SECRET ?? 'dev-only-admin-client-secret-change-me',
      },
    });
    expect(token.ok()).toBe(true);
    const { access_token: accessToken } = (await token.json()) as { access_token: string };
    const found = await request.get(`${kc}/admin/realms/konnectere/roles/${role}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(found.status()).toBe(200);
    expect(((await found.json()) as { description: string }).description).toBe(
      'Creado por el e2e real',
    );

    // Limpieza: el rol se borra desde la API para no acumular datos en el realm.
    await request.delete(`${kc}/admin/realms/konnectere/roles/${role}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(problems).toEqual([]);
  });
});
