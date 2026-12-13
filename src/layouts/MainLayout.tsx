import { useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  AppShell,
  BrandLogo,
  BrandSelector,
  Button,
  CommandPalette,
  Icon,
  Sidebar,
  ThemeToggle,
  Topbar,
  UserMenu,
  prepareNavItems,
  type UserMenuItem,
} from '@konnectere/ui';
import type { NavItem } from '@konnectere/contracts';
import { authPaths, useSession } from '@/auth';
import {
  InboxAnnouncements,
  InboxBell,
  NOTIFICATION_PREFERENCES_PATH,
  ShellInboxProvider,
  useContentAvailable,
} from '@/features/notifications/content-inbox';
import { unsubscribeBeforeLogout, usePush } from '@/features/notifications/push';
import { buildNavigation, flattenNavigation } from '@/modules/compose';
import { useShell } from '@/shell-context';
import { ABOUT_ITEM, HOME_ITEM, PROFILE_PATH, isPathActive } from './nav';

/** Navegación visible para la sesión y los ítems de la paleta de comandos. */
function useNavigationModel(modules: ReturnType<typeof useShell>['modules']) {
  const { session, hasPermission } = useSession();
  const navigate = useNavigate();
  const navigation = useMemo<NavItem[]>(
    () => [HOME_ITEM, ...buildNavigation(modules), ABOUT_ITEM],
    [modules],
  );
  const canSee = (item: NavItem) => item.permission === undefined || hasPermission(item.permission);

  const paletteItems = useMemo(
    () =>
      flattenNavigation(prepareNavItems(navigation, canSee)).map((item) => ({
        id: item.id,
        label: item.label,
        group: 'Ir a',
        icon: item.icon ? <Icon name={item.icon} size={16} /> : undefined,
        onSelect: () => void navigate(item.path),
      })),
    // canSee depende de la sesión (permisos).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, session, navigate],
  );
  return { navigation, canSee, paletteItems };
}

function useUserMenuItems(push: ReturnType<typeof usePush>, inbox: boolean): UserMenuItem[] {
  const navigate = useNavigate();
  return [
    { id: 'profile', label: 'Mi perfil', onSelect: () => void navigate(PROFILE_PATH) },
    ...(inbox
      ? [
          {
            id: 'notification-preferences',
            label: 'Preferencias de notificaciones',
            onSelect: () => void navigate(NOTIFICATION_PREFERENCES_PATH),
          },
        ]
      : []),
    ...(push.available && !push.subscribed
      ? [
          {
            id: 'push',
            label: 'Activar notificaciones push',
            onSelect: () => void push.subscribe(),
          },
        ]
      : []),
  ];
}

/** Layout de las rutas privadas: sidebar (navegación de los módulos), topbar y centro de notificaciones. */
export function MainLayout() {
  const { env, modules, contentHttp, events } = useShell();
  const { session, logout } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { navigation, canSee, paletteItems } = useNavigationModel(modules);

  const content = useContentAvailable(contentHttp, true);
  const push = usePush(content.api, content.available, env.BASE_URL);
  const userItems = useUserMenuItems(push, content.available);

  // Antes de destruir la sesión se quitan las suscripciones push de esta sesión (best-effort: no bloquea el cierre).
  const signOut = async () => {
    if (content.available) await unsubscribeBeforeLogout(content.api);
    void navigate(authPaths.loggedOut);
    await logout();
  };

  const name = session?.displayName ?? session?.username ?? '';

  return (
    <ShellInboxProvider http={contentHttp}>
      <AppShell
        sidebar={
          <Sidebar
            items={navigation}
            canSee={canSee}
            isActive={(path) => isPathActive(pathname, path)}
            renderLink={({ item, className, children, onClick }) => (
              <NavLink
                to={item.path}
                end={item.path === '/'}
                className={className}
                onClick={onClick}
              >
                {children}
              </NavLink>
            )}
          />
        }
        header={
          <Topbar
            logo={<BrandLogo />}
            search={
              <Button
                variant="outline"
                size="sm"
                className="w-full max-w-xs justify-start text-muted-foreground"
                onClick={() => setPaletteOpen(true)}
              >
                Buscar… <kbd className="ml-auto text-xs">Ctrl K</kbd>
              </Button>
            }
            brandSelector={<BrandSelector />}
            themeToggle={<ThemeToggle />}
            notifications={content.available ? <InboxBell events={events} /> : null}
            userMenu={
              <UserMenu
                user={{
                  name,
                  ...(session?.email ? { email: session.email } : {}),
                  ...(session?.avatarUrl ? { avatarUrl: session.avatarUrl } : {}),
                }}
                items={userItems}
                // Se quitan las suscripciones push y se navega a la pantalla pública antes de limpiar la sesión: así
                // RequireAuth no redirige al login. Con endSessionUrl el runtime de sesión sale al IdP.
                onLogout={() => void signOut()}
              />
            }
          />
        }
      >
        <Outlet />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} items={paletteItems} />
        {content.available ? <InboxAnnouncements /> : null}
      </AppShell>
    </ShellInboxProvider>
  );
}
