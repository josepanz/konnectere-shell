import { Link } from 'react-router';
import { Button, EmptyState } from '@konnectere/ui';

export function ForbiddenPage() {
  return (
    <EmptyState
      title="Acceso denegado"
      description="No tenés permisos para ver esta sección. Si creés que es un error, consultá con un administrador."
      action={
        <Button asChild>
          <Link to="/">Volver al inicio</Link>
        </Button>
      }
    />
  );
}
