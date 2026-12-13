import { useQuery, useMutation } from '@tanstack/react-query';
import type { NotificationsApi } from './api';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** Convierte la clave VAPID (base64url) al formato que exige `pushManager.subscribe`. */
export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export async function subscribeToPush(
  api: NotificationsApi,
  vapidKey: string,
  baseUrl: string,
): Promise<boolean> {
  const permission = await window.Notification.requestPermission();
  if (permission !== 'granted') return false;
  const registration = await navigator.serviceWorker.register(`${baseUrl}sw.js`);
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    }));
  const json = subscription.toJSON();
  if (!json.endpoint) throw new Error('La suscripción push no tiene endpoint');
  await api.subscribePush({
    kind: 'webpush',
    subscription: {
      endpoint: json.endpoint,
      ...(json.expirationTime !== undefined ? { expirationTime: json.expirationTime } : {}),
      ...(json.keys ? { keys: json.keys } : {}),
    },
  });
  return true;
}

/** Web Push opcional: sólo `available` si el navegador lo soporta y el BFF publica una clave VAPID. */
export function usePush(api: NotificationsApi, enabled: boolean, baseUrl: string) {
  const supported = isPushSupported();
  const vapid = useQuery({
    queryKey: ['knx', 'push', 'vapid'],
    queryFn: async () => (await api.vapidPublicKey()).key,
    enabled: enabled && supported,
    retry: false,
    staleTime: Infinity,
  });
  const key = vapid.data ?? null;
  const subscribe = useMutation({
    mutationFn: () => (key ? subscribeToPush(api, key, baseUrl) : Promise.resolve(false)),
  });
  return {
    available: supported && key !== null,
    subscribed: subscribe.data === true,
    subscribe: subscribe.mutateAsync,
  };
}

/** Tope de espera de la baja de push al cerrar sesión: un BFF lento no debe retener el logout. */
export const LOGOUT_UNSUBSCRIBE_TIMEOUT_MS = 3000;

/** Quita las suscripciones push de la sesión (scope `session`) antes de destruirla. Best-effort: nunca lanza. */
export async function unsubscribeBeforeLogout(
  api: NotificationsApi,
  timeoutMs = LOGOUT_UNSUBSCRIBE_TIMEOUT_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  try {
    await Promise.race([api.unsubscribePush('session').then(() => undefined), timeout]);
  } catch {
    // La baja es opcional: el cierre de sesión sigue igual.
  } finally {
    clearTimeout(timer);
  }
}
