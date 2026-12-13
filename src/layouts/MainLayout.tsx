import { useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  AppShell,
  BrandLogo,
  BrandSelector,
  Button,
  CommandPalette,
  Icon,
  LocaleSwitcher,
  Sidebar,
  ThemeToggle,
  Topbar,
  UserMenu,
  useTheme,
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
import { useLocalizedModules } from '@/i18n/use-localized';
import { useShellT } from '@/i18n/use-shell-t';
import { buildNavigation, flattenNavigation } from '@/modules/compose';
import { useShell } from '@/shell-context';
import { ABOUT_ITEM, HOME_ITEM, PROFILE_PATH, isPathActive } from './nav';

/** Navegación visible para la sesión y los ítems de la paleta de comandos. */
function useNavigationModel() {
  const { session, hasPermission } = useSession();
  const navigate = useNavigate();
  const t = useShellT();
  // Los labels de los módulos se re-traducen al cambiar de idioma (y aplican los overrides del operador).
  const modules = useLocalizedModules();
  const navigation = useMemo<NavItem[]>(
    () => [
      { ...HOME_ITEM, label: t('nav.home') },
      ...buildNavigation(modules),
      { ...ABOUT_ITEM, label: t('nav.about') },
    ],
    [modules, t],
  );
  const canSee = (item: NavItem) => item.permission === undefined || hasPermission(item.permission);

  const paletteItems = useMemo(
    () =>
      flattenNavigation(prepareNavItems(navigation, canSee)).map((item) => ({
        id: item.id,
        label: item.label,
        group: t('nav.goTo'),
        icon: item.icon ? <Icon name={item.icon} size={16} /> : undefined,
        onSelect: () => void navigate(item.path),
      })),
    // canSee depende de la sesión (permisos).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, session, navigate, t],
  );
  return { navigation, canSee, paletteItems };
}

function useUserMenuItems(push: ReturnType<typeof usePush>, inbox: boolean): UserMenuItem[] {
  const navigate = useNavigate();
  const t = useShellT();
  return [
    { id: 'profile', label: t('userMenu.profile'), onSelect: () => void navigate(PROFILE_PATH) },
    ...(inbox
      ? [
          {
            id: 'notification-preferences',
            label: t('userMenu.notificationPreferences'),
            onSelect: () => void navigate(NOTIFICATION_PREFERENCES_PATH),
          },
        ]
      : []),
    ...(push.available && !push.subscribed
      ? [
          {
            id: 'push',
            label: t('userMenu.enablePush'),
            onSelect: () => void push.subscribe(),
          },
        ]
      : []),
  ];
}

/** Layout de las rutas privadas: sidebar (navegación de los módulos), topbar y centro de notificaciones. */
export function MainLayout() {
  const { env, contentHttp, events } = useShell();
  const { brands } = useTheme();
  const t = useShellT();
  const { session, logout } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { navigation, canSee, paletteItems } = useNavigationModel();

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
                {t('search.button')} <kbd className="ml-auto text-xs">Ctrl K</kbd>
              </Button>
            }
            brandSelector={brands.length > 1 ? <BrandSelector /> : null}
            actions={<LocaleSwitcher />}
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
