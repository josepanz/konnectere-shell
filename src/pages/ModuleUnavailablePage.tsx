import { ErrorState } from '@konnectere/ui';
import { useModuleName } from '@/i18n/use-localized';
import { useShellT } from '@/i18n/use-shell-t';
import type { ModuleFailure } from '@/modules/types';

export function ModuleUnavailablePage({ failure }: { failure: ModuleFailure }) {
  const t = useShellT();
  const name = useModuleName(failure.id, failure.displayName);
  return <ErrorState title={t('module.unavailable', { name })} description={failure.message} />;
}
