import { Link } from 'react-router';
import { Button, EmptyState } from '@konnectere/ui';
import { useShellT } from '@/i18n/use-shell-t';

export function ForbiddenPage() {
  const t = useShellT();
  return (
    <EmptyState
      title={t('forbidden.title')}
      description={t('forbidden.description')}
      action={
        <Button asChild>
          <Link to="/">{t('common.backHome')}</Link>
        </Button>
      }
    />
  );
}
