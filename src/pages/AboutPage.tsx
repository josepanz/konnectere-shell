import { Card, CardContent, CardHeader, CardTitle, PageHeader } from '@konnectere/ui';
import { useShell } from '@/shell-context';

export function AboutPage() {
  const { env, modules, failures } = useShell();
  const rows: [string, string][] = [
    ['Aplicación', env.APP_NAME],
    ['Versión', __APP_VERSION__],
    ['Compilado', __BUILD_TIME__],
    ['Entorno', env.ENVIRONMENT],
    ['Module Federation', env.MF_ENABLED ? 'activado' : 'desactivado'],
  ];
  return (
    <>
      <PageHeader title="Acerca de" description="Información de esta instalación del shell." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Build</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd data-testid={`about-${label}`}>{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Módulos</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {modules.map((module) => (
                <li key={module.id}>
                  {module.displayName}{' '}
                  <span className="text-muted-foreground">v{module.version}</span>
                </li>
              ))}
              {failures.map((failure) => (
                <li key={`${failure.id}-${failure.reason}`} className="text-destructive">
                  {failure.displayName ?? failure.id}: {failure.message}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
