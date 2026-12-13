import { Link } from 'react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Icon,
  PageHeader,
  prepareNavItems,
} from '@konnectere/ui';
import { useSession } from '@/auth';
import type { ModuleFailure } from '@/modules/types';
import { useLocalizedModules, useModuleName } from '@/i18n/use-localized';
import { useShellT } from '@/i18n/use-shell-t';
import { useShell } from '@/shell-context';

function FailureAlert({ failure }: { failure: ModuleFailure }) {
  const t = useShellT();
  const name = useModuleName(failure.id, failure.displayName);
  return (
    <Alert variant="destructive">
      <AlertTitle>{t('home.moduleUnavailable', { name })}</AlertTitle>
      <AlertDescription>{failure.message}</AlertDescription>
    </Alert>
  );
}

/** Bienvenida con una tarjeta por módulo al que el usuario tiene acceso (según los permisos de su navegación). */
export function HomePage() {
  const { env, failures } = useShell();
  const modules = useLocalizedModules();
  const t = useShellT();
  const { session, hasPermission } = useSession();
  const cards = modules
    .map((module) => ({
      module,
      items: prepareNavItems(
        module.navigation,
        (item) => item.permission === undefined || hasPermission(item.permission),
      ),
    }))
    .filter(({ items }) => items.length > 0);

  return (
    <>
      <PageHeader
        title={t('home.greeting', { name: session?.displayName ?? session?.username ?? '' })}
        description={t('home.welcome', { appName: env.APP_NAME })}
      />
      {failures.length > 0 ? (
        <div className="mb-4 space-y-2">
          {failures.map((failure) => (
            <FailureAlert key={`${failure.id}-${failure.reason}`} failure={failure} />
          ))}
        </div>
      ) : null}
      {cards.length === 0 ? (
        <EmptyState title={t('home.empty.title')} description={t('home.empty.description')} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(({ module, items }) => (
            <Card key={module.id} data-testid={`module-card-${module.id}`}>
              <CardHeader>
                <CardTitle>{module.displayName}</CardTitle>
                <CardDescription>v{module.version}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1">
                  {items.map((item) => (
                    <li key={item.id}>
                      <Link
                        to={item.path}
                        className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
                      >
                        {item.icon ? <Icon name={item.icon} size={16} /> : null}
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
