import type { HttpClient } from '@konnectere/contracts';
import { SILENT_HEADER } from '@/lib/api';
import {
  NOTIFICATION_ROUTES,
  type PushSubscriptionRequest,
  type UnreadCount,
  type VapidPublicKey,
} from './types';

const silent = { headers: { [SILENT_HEADER]: '1' } };

/** Alcance al cerrar sesión: `session` borra sólo las suscripciones push de esta sesión. */
export type PushUnsubscribeScope = 'session' | 'device' | 'all';

/**
 * Cliente mínimo del BFF de contenido (`/api/content/v1`) para lo que el shell hace por sí mismo: comprobar que el
 * servicio responde, registrar/quitar Web Push y limpiarlo al salir. La bandeja, los anuncios y las preferencias los
 * resuelven los componentes de `@konnectere/content-web`. Sin toasts por errores.
 */
export function createNotificationsApi(http: HttpClient) {
  return {
    unreadCount: () => http.get<UnreadCount>(NOTIFICATION_ROUTES.unreadCount, silent),
    vapidPublicKey: () => http.get<VapidPublicKey>(NOTIFICATION_ROUTES.vapidPublicKey, silent),
    subscribePush: (body: PushSubscriptionRequest) =>
      http.post<undefined, PushSubscriptionRequest>(
        NOTIFICATION_ROUTES.pushSubscriptions,
        body,
        silent,
      ),
    unsubscribePush: (scope: PushUnsubscribeScope) =>
      http.post<{ removed: number }, { scope: PushUnsubscribeScope }>(
        PUSH_UNSUBSCRIBE_PATH,
        { scope },
        silent,
      ),
  };
}

export const PUSH_UNSUBSCRIBE_PATH = `${NOTIFICATION_ROUTES.pushSubscriptions}/unsubscribe`;

export type NotificationsApi = ReturnType<typeof createNotificationsApi>;
