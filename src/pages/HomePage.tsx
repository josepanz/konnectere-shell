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
import { useShell } from '@/shell-context';

/** Bienvenida con una tarjeta por módulo al que el usuario tiene acceso (según los permisos de su navegación). */
export function HomePage() {
  const { env, modules, failures } = useShell();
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
        title={`Hola, ${session?.displayName ?? session?.username ?? ''}`}
        description={`Bienvenido a ${env.APP_NAME}.`}
      />
      {failures.length > 0 ? (
        <div className="mb-4 space-y-2">
          {failures.map((failure) => (
            <Alert key={`${failure.id}-${failure.reason}`} variant="destructive">
              <AlertTitle>Módulo «{failure.displayName ?? failure.id}» no disponible</AlertTitle>
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          ))}
        </div>
      ) : null}
      {cards.length === 0 ? (
        <EmptyState
          title="No hay módulos disponibles"
          description="Tu usuario no tiene acceso a ningún módulo todavía."
        />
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
