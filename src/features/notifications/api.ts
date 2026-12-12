import type { HttpClient } from '@konnectere/contracts';
import { SILENT_HEADER } from '@/lib/api';
import {
  NOTIFICATION_ROUTES,
  notificationPath,
  type NotificationPage,
  type PushSubscriptionRequest,
  type UnreadCount,
  type VapidPublicKey,
} from './types';

const silent = { headers: { [SILENT_HEADER]: '1' } };

/** Cliente del centro de notificaciones (BFF de contenido, `/api/content/v1`). Sin toasts por errores. */
export function createNotificationsApi(http: HttpClient) {
  return {
    list: (params: { cursor?: string | null; limit?: number; unread?: boolean }) =>
      http.get<NotificationPage>(NOTIFICATION_ROUTES.list, {
        ...silent,
        query: {
          ...(params.cursor ? { cursor: params.cursor } : {}),
          limit: params.limit ?? 20,
          ...(params.unread ? { unread: true } : {}),
        },
      }),
    unreadCount: () => http.get<UnreadCount>(NOTIFICATION_ROUTES.unreadCount, silent),
    markRead: (id: string) =>
      http.post<undefined>(notificationPath(NOTIFICATION_ROUTES.read, id), undefined, silent),
    markAllRead: () => http.post<undefined>(NOTIFICATION_ROUTES.readAll, undefined, silent),
    remove: (id: string) =>
      http.delete<undefined>(notificationPath(NOTIFICATION_ROUTES.remove, id), silent),
    vapidPublicKey: () => http.get<VapidPublicKey>(NOTIFICATION_ROUTES.vapidPublicKey, silent),
    subscribePush: (body: PushSubscriptionRequest) =>
      http.post<undefined, PushSubscriptionRequest>(
        NOTIFICATION_ROUTES.pushSubscriptions,
        body,
        silent,
      ),
  };
}

export type NotificationsApi = ReturnType<typeof createNotificationsApi>;
