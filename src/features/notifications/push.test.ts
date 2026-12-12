import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NotificationsApi } from './api';
import { isPushSupported, subscribeToPush, urlBase64ToUint8Array } from './push';

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('push', () => {
  it('decodifica la clave VAPID base64url', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([251, 255]);
  });

  it('jsdom no soporta push', () => {
    expect(isPushSupported()).toBe(false);
  });

  function stubBrowser(permission: NotificationPermission) {
    const subscription = { toJSON: () => ({ endpoint: 'https://push.example.com/abc' }) };
    const registration = {
      pushManager: {
        getSubscription: vi.fn(async () => null),
        subscribe: vi.fn(async () => subscription),
      },
    };
    const register = vi.fn(async () => registration);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register, ready: Promise.resolve(registration) },
    });
    vi.stubGlobal('Notification', { requestPermission: vi.fn(async () => permission) });
    return { register, registration };
  }

  it('registra el SW, se suscribe y envía la suscripción al BFF', async () => {
    const { register, registration } = stubBrowser('granted');
    const api = { subscribePush: vi.fn(async () => undefined) } as unknown as NotificationsApi;
    await expect(subscribeToPush(api, 'AQID', '/app/')).resolves.toBe(true);
    expect(register).toHaveBeenCalledWith('/app/sw.js');
    expect(registration.pushManager.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true }),
    );
    expect(api.subscribePush).toHaveBeenCalledWith({
      kind: 'webpush',
      subscription: { endpoint: 'https://push.example.com/abc' },
    });
  });

  it('no hace nada si el usuario deniega el permiso', async () => {
    const { register } = stubBrowser('denied');
    const api = { subscribePush: vi.fn() } as unknown as NotificationsApi;
    await expect(subscribeToPush(api, 'AQID', '/')).resolves.toBe(false);
    expect(register).not.toHaveBeenCalled();
    expect(api.subscribePush).not.toHaveBeenCalled();
  });
});
