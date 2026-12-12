import { describe, expect, it } from 'vitest';
import { trimTrailingSlashes } from './path';

describe('trimTrailingSlashes', () => {
  it('quita una o varias barras finales', () => {
    expect(trimTrailingSlashes('/app/')).toBe('/app');
    expect(trimTrailingSlashes('/app///')).toBe('/app');
  });
  it('no toca rutas sin barra final ni la barra interna', () => {
    expect(trimTrailingSlashes('/a/b')).toBe('/a/b');
    expect(trimTrailingSlashes('')).toBe('');
  });
  it('una raíz queda vacía', () => {
    expect(trimTrailingSlashes('/')).toBe('');
  });
});
