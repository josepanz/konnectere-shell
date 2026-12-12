import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Switch,
  Label,
  cn,
} from '@konnectere/ui';
import type { NotificationsApi } from './api';
import { useNotificationList } from './use-notifications';
import type { AppNotification, NotificationSeverity } from './types';

const SEVERITY_VARIANT: Record<
  NotificationSeverity,
  'secondary' | 'default' | 'destructive' | 'outline'
> = {
  info: 'secondary',
  success: 'default',
  warning: 'outline',
  error: 'destructive',
};

/** Sólo se navega a rutas internas; un enlace externo se abre en pestaña nueva sin referrer. */
export function resolveNotificationLink(
  link: string | undefined,
): { internal: string } | { external: string } | null {
  if (!link) return null;
  if (link.startsWith('/') && !link.startsWith('//')) return { internal: link };
  try {
    const url = new URL(link);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? { external: url.toString() }
      : null;
  } catch {
    return null;
  }
}

export interface NotificationsPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: NotificationsApi;
  onRead: (id: string) => void;
  onReadAll: () => void;
  onRemove: (id: string) => void;
}

type NotificationList = ReturnType<typeof useNotificationList>;

interface NotificationRowProps {
  item: AppNotification;
  onActivate: (item: AppNotification) => void;
  onRemove: (id: string) => void;
}

function NotificationRow({ item, onActivate, onRemove }: NotificationRowProps) {
  return (
    <li
      data-unread={item.readAt ? undefined : true}
      className={cn('flex items-start gap-2 rounded-md border p-3', !item.readAt && 'bg-accent/40')}
    >
      <button
        type="button"
        onClick={() => onActivate(item)}
        className="min-w-0 flex-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-center gap-2">
          <Badge variant={SEVERITY_VARIANT[item.severity]}>{item.category}</Badge>
          <time className="text-xs text-muted-foreground" dateTime={item.createdAt}>
            {new Date(item.createdAt).toLocaleString('es')}
          </time>
        </div>
        <p className={cn('mt-1 text-sm', !item.readAt && 'font-semibold')}>{item.title}</p>
        <p className="text-sm text-muted-foreground">{item.body}</p>
      </button>
      <IconButton
        aria-label={`Eliminar notificación: ${item.title}`}
        onClick={() => onRemove(item.id)}
      >
        <span aria-hidden>×</span>
      </IconButton>
    </li>
  );
}

interface NotificationBodyProps {
  list: NotificationList;
  items: AppNotification[];
  unreadOnly: boolean;
  onActivate: (item: AppNotification) => void;
  onRemove: (id: string) => void;
}

function NotificationBody({
  list,
  items,
  unreadOnly,
  onActivate,
  onRemove,
}: NotificationBodyProps) {
  if (list.isPending) {
    return (
      <div className="space-y-2 p-2">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (list.isError) {
    return (
      <ErrorState
        title="No se pudieron cargar las notificaciones"
        onRetry={() => void list.refetch()}
      />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState title={unreadOnly ? 'No hay notificaciones sin leer' : 'No hay notificaciones'} />
    );
  }
  return (
    <ul className="space-y-1">
      {items.map((item) => (
        <NotificationRow key={item.id} item={item} onActivate={onActivate} onRemove={onRemove} />
      ))}
    </ul>
  );
}

export function NotificationsPanel({
  open,
  onOpenChange,
  api,
  onRead,
  onReadAll,
  onRemove,
}: NotificationsPanelProps) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const navigate = useNavigate();
  const list = useNotificationList(api, unreadOnly, open);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  const activate = (item: AppNotification) => {
    if (!item.readAt) onRead(item.id);
    const target = resolveNotificationLink(item.link);
    if (!target) return;
    if ('internal' in target) {
      onOpenChange(false);
      void navigate(target.internal);
    } else {
      window.open(target.external, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full max-w-md flex-col gap-0 p-0">
        <SheetHeader className="border-b p-4">
          <SheetTitle>Notificaciones</SheetTitle>
          <SheetDescription className="sr-only">Centro de notificaciones</SheetDescription>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Switch id="notif-unread-only" checked={unreadOnly} onCheckedChange={setUnreadOnly} />
              <Label htmlFor="notif-unread-only">Sólo sin leer</Label>
            </div>
            <Button variant="outline" size="sm" onClick={onReadAll}>
              Marcar todas como leídas
            </Button>
          </div>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-2">
          <NotificationBody
            list={list}
            items={items}
            unreadOnly={unreadOnly}
            onActivate={activate}
            onRemove={onRemove}
          />
          {list.hasNextPage ? (
            <div className="p-2 text-center">
              <Button
                variant="ghost"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                Cargar más
              </Button>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
