import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { vi } from 'vitest';
import {
  defineModule,
  hasPermission,
  type Permission,
  type Session,
  type SessionReader,
} from '@konnectere/contracts';

/** Estado controlable de la sesión para los tests (sustituye a `@/auth`). */
export const sessionState: {
  status: 'loading' | 'authenticated' | 'anonymous';
  session: Session | null;
  logout: ReturnType<typeof vi.fn>;
} = {
  status: 'authenticated',
  session: null,
  logout: vi.fn(async () => undefined),
};

export function makeSession(permissions: Permission[] = [], name = 'Ada Test'): Session {
  return {
    userId: 'u1',
    provider: 'local',
    authMethod: 'local',
    username: 'ada',
    displayName: name,
    email: 'ada@example.com',
    roles: [],
    permissions,
    expiresAt: Date.now() + 3_600_000,
  };
}

export function setSession(permissions: Permission[] | null): void {
  sessionState.status = permissions ? 'authenticated' : 'anonymous';
  sessionState.session = permissions ? makeSession(permissions) : null;
  sessionState.logout.mockClear();
}

const can = (required: Permission | readonly Permission[], mode?: 'any' | 'all') =>
  hasPermission(sessionState.session?.permissions ?? [], required, mode);

export const authMock = {
  useSession: () => ({
    status: sessionState.status,
    session: sessionState.session,
    refresh: async () => undefined,
    logout: sessionState.logout,
    hasPermission: can,
  }),
  usePermission: can,
  SessionProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  RequireAuth: ({ children }: { children: ReactNode }) =>
    sessionState.status === 'authenticated' ? (
      <>{children}</>
    ) : (
      <Navigate to="/auth/login" replace />
    ),
  RequirePermission: ({
    permission,
    mode,
    forbidden,
    children,
  }: {
    permission: Permission | readonly Permission[];
    mode?: 'any' | 'all';
    forbidden?: ReactNode;
    children: ReactNode;
  }) => <>{can(permission, mode) ? children : (forbidden ?? null)}</>,
  authPaths: {
    login: '/auth/login',
    loggedOut: '/auth/logged-out',
    profile: '/auth/profile',
  },
  createSessionReader: (): SessionReader => ({
    current: () => sessionState.session,
    can,
    subscribe: () => () => undefined,
  }),
  authModule: defineModule({
    id: 'auth',
    displayName: 'Autenticación',
    version: '1.0.0',
    basePath: '/auth',
    navigation: [],
    routes: {
      public: [{ path: 'login', element: <h1>Pantalla de login</h1> }],
      private: [{ path: 'profile', element: <h1>Mi perfil</h1> }],
    },
  }),
};
