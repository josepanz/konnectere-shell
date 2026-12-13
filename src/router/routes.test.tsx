import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineModule, type KonnectereModule } from '@konnectere/contracts';
import { renderShell } from '@/test/render';
import { setSession, sessionState } from '@/test/auth-mock';

vi.mock('@/auth', async () => (await import('@/test/auth-mock')).authMock);

function Boom(): never {
  throw new Error('explotó el módulo');
}

const crm: KonnectereModule = defineModule({
  id: 'crm',
  displayName: 'CRM',
  version: '2.1.0',
  basePath: '/crm',
  navigation: [
    {
      id: 'contacts',
      label: 'Contactos',
      path: '/crm/contacts',
      icon: 'users',
      order: 10,
      permission: 'crm:contacts.read',
    },
    {
      id: 'reports',
      label: 'Reportes',
      path: '/crm/reports',
      order: 20,
      permission: 'crm:reports.read',
    },
    { id: 'help', label: 'Ayuda CRM', path: '/crm/help', order: 30 },
  ],
  routes: {
    public: [{ path: '/crm/public', element: <h1>Pública CRM</h1> }],
    private: [
      { path: '/crm/contacts', element: <h1>Lista de contactos</h1> },
      { path: 'reports', element: <h1>Reportes CRM</h1> },
      { path: 'help', element: <h1>Ayuda CRM</h1> },
      { index: true, element: <h1>Inicio CRM</h1> },
    ],
  },
});

const broken: KonnectereModule = defineModule({
  id: 'roto',
  displayName: 'Módulo roto',
  version: '1.0.0',
  basePath: '/roto',
  navigation: [{ id: 'roto', label: 'Roto', path: '/roto' }],
  routes: { private: [{ path: '/roto', element: <Boom /> }] },
});

describe('composición de rutas', () => {
  beforeEach(() => {
    setSession(['crm:contacts.read']);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('muestra la navegación de los módulos filtrada por permisos', async () => {
    renderShell({ modules: [crm, broken] });
    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).getByText('Inicio')).toBeInTheDocument();
    expect(within(nav).getByText('Contactos')).toBeInTheDocument();
    expect(within(nav).getByText('Ayuda CRM')).toBeInTheDocument();
    expect(within(nav).queryByText('Reportes')).not.toBeInTheDocument();
    expect(within(nav).getByText('Acerca de')).toBeInTheDocument();
  });

  it('platform:admin ve toda la navegación', async () => {
    setSession(['platform:admin']);
    renderShell({ modules: [crm] });
    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).getByText('Reportes')).toBeInTheDocument();
  });

  it('permite una ruta con el permiso declarado en su NavItem', async () => {
    renderShell({ modules: [crm], path: '/crm/contacts' });
    expect(await screen.findByRole('heading', { name: 'Lista de contactos' })).toBeInTheDocument();
  });

  it('muestra 403 en una ruta (relativa al basePath) sin el permiso', async () => {
    renderShell({ modules: [crm], path: '/crm/reports' });
    expect(await screen.findByText('Acceso denegado')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Reportes CRM' })).not.toBeInTheDocument();
  });

  it('rutas sin permiso declarado son accesibles; el índice ocupa el basePath', async () => {
    renderShell({ modules: [crm], path: '/crm/help' });
    expect(await screen.findByRole('heading', { name: 'Ayuda CRM' })).toBeInTheDocument();
  });

  it('el índice de un módulo se monta en su basePath', async () => {
    renderShell({ modules: [crm], path: '/crm' });
    expect(await screen.findByRole('heading', { name: 'Inicio CRM' })).toBeInTheDocument();
  });

  it('las rutas públicas no exigen sesión', async () => {
    setSession(null);
    renderShell({ modules: [crm], path: '/crm/public' });
    expect(await screen.findByRole('heading', { name: 'Pública CRM' })).toBeInTheDocument();
  });

  it('sin sesión, una ruta privada redirige al login', async () => {
    setSession(null);
    const { router } = renderShell({ modules: [crm], path: '/crm/contacts' });
    await screen.findByText('Pantalla de login').catch(() => undefined);
    expect(router.state.location.pathname).toBe('/auth/login');
  });

  it('muestra 404 para rutas desconocidas', async () => {
    renderShell({ modules: [crm], path: '/no-existe' });
    expect(await screen.findByText('Página no encontrada')).toBeInTheDocument();
  });

  it('un módulo roto no tumba el shell: error por módulo y navegación intacta', async () => {
    const user = userEvent.setup();
    renderShell({ modules: [crm, broken], path: '/roto' });
    expect(await screen.findByText(/El módulo «Módulo roto» tuvo un problema/)).toBeInTheDocument();
    expect(screen.getByText('explotó el módulo')).toBeInTheDocument();
    // el resto del shell sigue vivo
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    await user.click(within(nav).getByText('Contactos'));
    expect(await screen.findByRole('heading', { name: 'Lista de contactos' })).toBeInTheDocument();
  });

  it('una ruta de un módulo caído muestra su aviso de indisponibilidad', async () => {
    renderShell({
      modules: [crm],
      failures: [
        { id: 'reportes', displayName: 'Reportes', reason: 'remote', message: 'remote caído' },
      ],
      path: '/reportes/lista',
    });
    expect(await screen.findByText(/El módulo «Reportes» no está disponible/)).toBeInTheDocument();
    expect(screen.getByText('remote caído')).toBeInTheDocument();
  });

  it('la home lista una tarjeta por módulo accesible y los módulos con error', async () => {
    renderShell({
      modules: [crm],
      failures: [{ id: 'reportes', reason: 'remote', message: 'sin conexión' }],
    });
    const card = await screen.findByTestId('module-card-crm');
    expect(within(card).getByText('CRM')).toBeInTheDocument();
    expect(within(card).getByText('Contactos')).toBeInTheDocument();
    expect(within(card).queryByText('Reportes')).not.toBeInTheDocument();
    expect(screen.getByText(/Módulo «reportes» no disponible/)).toBeInTheDocument();
    expect(screen.getByText('Hola, Ada Test')).toBeInTheDocument();
  });

  it('la home indica cuando no hay módulos accesibles', async () => {
    setSession([]);
    renderShell({ modules: [] });
    expect(await screen.findByText('No hay módulos disponibles')).toBeInTheDocument();
  });

  it('la página Acerca de muestra versión y fecha de build', async () => {
    renderShell({ modules: [crm], path: '/about' });
    expect(await screen.findByTestId('about-version')).toHaveTextContent(__APP_VERSION__);
    expect(screen.getByTestId('about-built')).toHaveTextContent(__BUILD_TIME__);
    expect(screen.getByText('CRM')).toBeInTheDocument();
  });

  it('cierra sesión desde el menú de usuario', async () => {
    const user = userEvent.setup();
    const { router } = renderShell({ modules: [crm] });
    await user.click(await screen.findByRole('button', { name: /Menú de Ada Test/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }));
    expect(sessionState.logout).toHaveBeenCalled();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/auth/logged-out'));
  });

  it('el menú de usuario lleva al perfil', async () => {
    const user = userEvent.setup();
    const { router } = renderShell({ modules: [crm] });
    await user.click(await screen.findByRole('button', { name: /Menú de Ada Test/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Mi perfil' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/auth/profile'));
  });

  it('la paleta de comandos (Ctrl+K) lista sólo rutas permitidas y navega', async () => {
    const user = userEvent.setup();
    const { router } = renderShell({ modules: [crm] });
    await screen.findByRole('navigation', { name: 'Navegación principal' });
    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Contactos')).toBeInTheDocument();
    expect(within(dialog).queryByText('Reportes')).not.toBeInTheDocument();
    await user.click(within(dialog).getByText('Contactos'));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/crm/contacts'));
  });
});
