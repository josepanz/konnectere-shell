import { Card, CardContent, CardHeader, CardTitle, PageHeader } from '@konnectere/ui';
import { useLocalizedModules } from '@/i18n/use-localized';
import { useShellT } from '@/i18n/use-shell-t';
import { useShell } from '@/shell-context';

export function AboutPage() {
  const { env, failures } = useShell();
  const modules = useLocalizedModules();
  const t = useShellT();
  // `id` estable (independiente del idioma) para los tests e2e; `label` traducido.
  const rows: { id: string; label: string; value: string }[] = [
    { id: 'app', label: t('about.app'), value: env.APP_NAME },
    { id: 'version', label: t('about.version'), value: __APP_VERSION__ },
    { id: 'built', label: t('about.builtAt'), value: __BUILD_TIME__ },
    { id: 'environment', label: t('about.environment'), value: env.ENVIRONMENT },
    {
      id: 'module-federation',
      label: t('about.moduleFederation'),
      value: env.MF_ENABLED ? t('about.enabled') : t('about.disabled'),
    },
  ];
  return (
    <>
      <PageHeader title={t('about.title')} description={t('about.description')} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('about.build')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {rows.map(({ id, label, value }) => (
                <div key={id} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd data-testid={`about-${id}`}>{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('about.modules')}</CardTitle>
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
