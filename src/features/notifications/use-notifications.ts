import { useEffect, useMemo } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import type { EventBus, HttpClient } from '@konnectere/contracts';
import { toast } from '@konnectere/ui';
import { createNotificationsApi } from './api';
import { connectNotificationStream, type EventSourceFactory } from './sse';
import { NOTIFICATION_ROUTES, type AppNotification, type NotificationPage } from './types';

export const UNREAD_KEY = ['knx', 'notifications', 'unread-count'] as const;
export const LIST_KEY = ['knx', 'notifications', 'list'] as const;

export interface UseNotificationsOptions {
  http: HttpClient;
  events: EventBus;
  /** Sólo se conecta con sesión activa. */
  enabled: boolean;
  eventSourceFactory?: EventSourceFactory;
}

type ListData = InfiniteData<NotificationPage, string | null>;

/**
 * Estado del centro de notificaciones: contador (con SSE), lista paginada y acciones.
 * `available` es `false` mientras el BFF de contenido no responde: la UI oculta la campana sin ruido.
 */
export function useNotifications({
  http,
  events,
  enabled,
  eventSourceFactory,
}: UseNotificationsOptions) {
  const queryClient = useQueryClient();
  const api = useMemo(() => createNotificationsApi(http), [http]);

  const unread = useQuery({
    queryKey: UNREAD_KEY,
    queryFn: async () => (await api.unreadCount()).count,
    enabled,
    retry: false,
    staleTime: 60_000,
  });
  const count = unread.data ?? 0;

  useEffect(() => {
    events.emit('notifications:unread-count', { count });
  }, [events, count]);

  useEffect(() => {
    if (!enabled || !unread.isSuccess) return undefined;
    return connectNotificationStream(
      `${http.baseUrl}${NOTIFICATION_ROUTES.stream}`,
      {
        onUnreadCount: (value) => queryClient.setQueryData(UNREAD_KEY, value),
        onCreated: (notification) => {
          queryClient.setQueryData<number>(UNREAD_KEY, (previous) => (previous ?? 0) + 1);
          void queryClient.invalidateQueries({ queryKey: LIST_KEY });
          events.emit('notifications:received', notification);
          const show = toast[notification.severity] ?? toast;
          show(notification.title, { description: notification.body, id: notification.id });
        },
        onRead: (id) => {
          queryClient.setQueriesData<ListData>({ queryKey: LIST_KEY }, (data) =>
            data
              ? mapItems(data, (item) =>
                  item.id === id
                    ? { ...item, readAt: item.readAt ?? new Date().toISOString() }
                    : item,
                )
              : data,
          );
        },
      },
      eventSourceFactory ? { factory: eventSourceFactory } : {},
    );
  }, [enabled, unread.isSuccess, http.baseUrl, queryClient, events, eventSourceFactory]);

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: UNREAD_KEY });
    void queryClient.invalidateQueries({ queryKey: LIST_KEY });
  };

  const markRead = useMutation({ mutationFn: api.markRead, onSuccess: refreshAll });
  const markAllRead = useMutation({ mutationFn: api.markAllRead, onSuccess: refreshAll });
  const remove = useMutation({ mutationFn: api.remove, onSuccess: refreshAll });

  return {
    /** El BFF de contenido respondió: la campana puede mostrarse. */
    available: enabled && unread.isSuccess,
    count,
    api,
    markRead: markRead.mutate,
    markAllRead: markAllRead.mutate,
    remove: remove.mutate,
  };
}

export function useNotificationList(
  api: ReturnType<typeof createNotificationsApi>,
  unreadOnly: boolean,
  open: boolean,
) {
  return useInfiniteQuery({
    queryKey: [...LIST_KEY, { unreadOnly }],
    queryFn: ({ pageParam }) => api.list({ cursor: pageParam, unread: unreadOnly }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: NotificationPage) => last.nextCursor,
    enabled: open,
    retry: false,
  });
}

function mapItems(data: ListData, fn: (item: AppNotification) => AppNotification): ListData {
  return { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map(fn) })) };
}
