import { expect, type Page } from '@playwright/test';

/** Inicia sesión con el formulario de credenciales de auth-web. */
export async function login(page: Page, user = 'demo', password = 'demo'): Promise<void> {
  await page.getByLabel(/usuario|correo|email|identificador/i).fill(user);
  await page
    .getByLabel(/contraseña/i)
    .first()
    .fill(password);
  await page.getByRole('button', { name: /ingresar|iniciar sesión|entrar/i }).click();
}

/** Cierra el popup de anuncio al login si aparece (content-web); sin anuncios pendientes no hace nada. */
export async function dismissAnnouncements(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog');
  try {
    await dialog.waitFor({ state: 'visible', timeout: 3_000 });
  } catch {
    return;
  }
  while (await dialog.isVisible()) {
    await dialog
      .getByRole('button', { name: /Cerrar|Siguiente/ })
      .first()
      .click();
    await dialog.waitFor({ state: 'hidden', timeout: 1_500 }).catch(() => undefined);
  }
}

export async function expectLoggedIn(
  page: Page,
  options: { announcements?: 'dismiss' | 'keep' } = {},
): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  // Un popup de anuncio es modal y deja el resto de la página fuera del árbol de accesibilidad: se acepta cualquiera.
  await expect(nav.or(page.getByRole('dialog'))).toBeVisible();
  if (options.announcements !== 'keep') await dismissAnnouncements(page);
  await expect(nav).toBeVisible();
}
