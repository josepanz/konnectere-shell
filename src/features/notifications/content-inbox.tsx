import { useCallback, useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ContentInboxProvider,
  LoginAnnouncements,
  NotificationBell,
  NotificationPreferences,
} from '@konnectere/content-web';
import type { EventBus, HttpClient } from '@konnectere/contracts';
import { toast } from '@konnectere/ui';
import { useShellT } from '@/i18n/use-shell-t';
import { createNotificationsApi } from './api';
import type { AppNotification } from './types';

export const CONTENT_AVAILABLE_KEY = ['knx', 'content', 'available'] as const;

/**
 * `true` cuando el BFF de contenido responde (con sesión): sólo entonces se muestran la campana, los anuncios y las
 * preferencias, así un shell sin el servicio no muestra ruido.
 */
export function useContentAvailable(http: HttpClient, enabled: boolean) {
  const api = useMemo(() => createNotificationsApi(http), [http]);
  const probe = useQuery({
    queryKey: CONTENT_AVAILABLE_KEY,
    queryFn: async () => (await api.unreadCount()).count,
    enabled,
    retry: false,
    staleTime: 60_000,
  });
  return { api, available: enabled && probe.isSuccess };
}

/** Provee el cliente de la bandeja (el `http` del shell, con CSRF y manejo de sesión) a los componentes de content-web. */
export function ShellInboxProvider({ http, children }: { http: HttpClient; children: ReactNode }) {
  return <ContentInboxProvider http={http}>{children}</ContentInboxProvider>;
}

/**
 * Campana del inbox (content-web) con el puente al bus de eventos del shell y el aviso en vivo; no duplica la lógica de
 * lista, SSE ni acciones: sólo adapta la navegación y reemite los eventos del contrato (`notifications:*`).
 */
export function InboxBell({ events }: { events: EventBus }) {
  const navigate = useNavigate();
  const onNavigate = useCallback((path: string) => void navigate(path), [navigate]);
  const onUnreadChange = useCallback(
    (count: number) => events.emit('notifications:unread-count', { count }),
    [events],
  );
  const onReceived = useCallback(
    (item: AppNotification) => {
      events.emit('notifications:received', item);
      const show = toast[item.severity] ?? toast;
      show(item.title, { description: item.body, id: item.id });
    },
    [events],
  );
  return (
    <NotificationBell
      onNavigate={onNavigate}
      onUnreadChange={onUnreadChange}
      onReceived={onReceived}
    />
  );
}

/** Popups de anuncios al login (con tope diario del servicio); se monta una vez dentro del layout privado. */
export function InboxAnnouncements() {
  const navigate = useNavigate();
  return <LoginAnnouncements onNavigate={(path) => void navigate(path)} />;
}

export const NOTIFICATION_PREFERENCES_PATH = '/notifications/preferences';

/** Pantalla de preferencias de notificación del usuario (ruta del menú de usuario). */
export function NotificationPreferencesPage() {
  const t = useShellT();
  return (
    <section className="space-y-4" aria-labelledby="notif-prefs-title">
      <h1 id="notif-prefs-title" className="text-2xl font-semibold">
        {t('notifications.preferences.title')}
      </h1>
      <NotificationPreferences />
    </section>
  );
}
