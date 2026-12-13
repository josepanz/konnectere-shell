import { Link } from 'react-router';
import { Button, EmptyState } from '@konnectere/ui';
import { useShellT } from '@/i18n/use-shell-t';

export function NotFoundPage() {
  const t = useShellT();
  return (
    <EmptyState
      title={t('notFound.title')}
      description={t('notFound.description')}
      action={
        <Button asChild>
          <Link to="/">{t('common.backHome')}</Link>
        </Button>
      }
    />
  );
}
