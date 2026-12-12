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

export async function expectLoggedIn(page: Page): Promise<void> {
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
}
