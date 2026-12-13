import { defineMessages, type Locale, type Messages } from '@konnectere/ui';

/** Namespace de los textos propios del shell. */
export const SHELL_NS = 'shell';

const es = {
  'nav.home': 'Inicio',
  'nav.about': 'Acerca de',
  'nav.goTo': 'Ir a',
  'search.button': 'Buscar…',
  'userMenu.profile': 'Mi perfil',
  'userMenu.notificationPreferences': 'Preferencias de notificaciones',
  'userMenu.enablePush': 'Activar notificaciones push',
  'modules.auth': 'Autenticación',
  'modules.admin': 'Administración',
  'modules.crm': 'CRM',
  'modules.content': 'Contenido',
  'home.greeting': 'Hola, {name}',
  'home.welcome': 'Bienvenido a {appName}.',
  'home.moduleUnavailable': 'Módulo «{name}» no disponible',
  'home.empty.title': 'No hay módulos disponibles',
  'home.empty.description': 'Tu usuario no tiene acceso a ningún módulo todavía.',
  'about.title': 'Acerca de',
  'about.description': 'Información de esta instalación del shell.',
  'about.build': 'Build',
  'about.modules': 'Módulos',
  'about.app': 'Aplicación',
  'about.version': 'Versión',
  'about.builtAt': 'Compilado',
  'about.environment': 'Entorno',
  'about.moduleFederation': 'Module Federation',
  'about.enabled': 'activado',
  'about.disabled': 'desactivado',
  'forbidden.title': 'Acceso denegado',
  'forbidden.description':
    'No tenés permisos para ver esta sección. Si creés que es un error, consultá con un administrador.',
  'notFound.title': 'Página no encontrada',
  'notFound.description': 'La dirección no existe o fue movida.',
  'common.backHome': 'Volver al inicio',
  'common.retry': 'Reintentar',
  'module.loading': 'Cargando módulo',
  'module.unavailable': 'El módulo «{name}» no está disponible',
  'module.failed': 'El módulo «{name}» tuvo un problema',
  'module.unexpectedError': 'Error inesperado',
  'notifications.preferences.title': 'Preferencias de notificaciones',
  'api.offline': 'Sin conexión con el servidor',
  'boot.failed.title': 'No se pudo iniciar la aplicación',
  'boot.failed.unknown': 'Error desconocido',
} satisfies Messages;

const en: Record<keyof typeof es, string> = {
  'nav.home': 'Home',
  'nav.about': 'About',
  'nav.goTo': 'Go to',
  'search.button': 'Search…',
  'userMenu.profile': 'My profile',
  'userMenu.notificationPreferences': 'Notification preferences',
  'userMenu.enablePush': 'Enable push notifications',
  'modules.auth': 'Authentication',
  'modules.admin': 'Administration',
  'modules.crm': 'CRM',
  'modules.content': 'Content',
  'home.greeting': 'Hello, {name}',
  'home.welcome': 'Welcome to {appName}.',
  'home.moduleUnavailable': 'Module "{name}" is unavailable',
  'home.empty.title': 'No modules available',
  'home.empty.description': 'Your user does not have access to any module yet.',
  'about.title': 'About',
  'about.description': 'Information about this installation of the shell.',
  'about.build': 'Build',
  'about.modules': 'Modules',
  'about.app': 'Application',
  'about.version': 'Version',
  'about.builtAt': 'Built',
  'about.environment': 'Environment',
  'about.moduleFederation': 'Module Federation',
  'about.enabled': 'enabled',
  'about.disabled': 'disabled',
  'forbidden.title': 'Access denied',
  'forbidden.description':
    'You do not have permission to view this section. If you think this is a mistake, contact an administrator.',
  'notFound.title': 'Page not found',
  'notFound.description': 'The address does not exist or was moved.',
  'common.backHome': 'Back to home',
  'common.retry': 'Retry',
  'module.loading': 'Loading module',
  'module.unavailable': 'The module "{name}" is unavailable',
  'module.failed': 'The module "{name}" ran into a problem',
  'module.unexpectedError': 'Unexpected error',
  'notifications.preferences.title': 'Notification preferences',
  'api.offline': 'No connection to the server',
  'boot.failed.title': 'The application could not start',
  'boot.failed.unknown': 'Unknown error',
};

/** Catálogo del namespace `shell` (`es` es el texto original). */
export const shellMessages = defineMessages(SHELL_NS, { es, en });

/**
 * Texto del shell fuera de React (arranque, avisos globales). Cae en el idioma base y luego en `es`.
 * No aplica overrides: dentro de React usá `useShellT`.
 */
export function shellText(
  locale: Locale,
  key: string,
  params?: Readonly<Record<string, string | number>>,
): string {
  const base = locale.toLowerCase().split('-')[0] ?? 'es';
  const { messages } = shellMessages;
  const raw = messages[locale]?.[key] ?? messages[base]?.[key] ?? messages.es?.[key] ?? key;
  return params
    ? raw.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match))
    : raw;
}
