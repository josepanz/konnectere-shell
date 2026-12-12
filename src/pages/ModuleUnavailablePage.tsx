import { ErrorState } from '@konnectere/ui';
import type { ModuleFailure } from '@/modules/types';

export function ModuleUnavailablePage({ failure }: { failure: ModuleFailure }) {
  return (
    <ErrorState
      title={`El módulo «${failure.displayName ?? failure.id}» no está disponible`}
      description={failure.message}
    />
  );
}
