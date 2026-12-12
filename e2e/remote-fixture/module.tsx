import { defineModule } from '@konnectere/contracts';
import { useSession } from '@konnectere/auth-web';

/**
 * Remote mínimo de Module Federation para el e2e del shell. Usa `useSession` a propósito: si el shell no comparte
 * `@konnectere/auth-web` como singleton, el remote trae su propia copia y falla con «useSession requiere <SessionProvider>».
 */
function FederatedPage() {
  const { session } = useSession();
  return (
    <section>
      <h1>Remote federado activo</h1>
      <p data-testid="fed-user">Sesión compartida: {session?.displayName ?? 'sin sesión'}</p>
    </section>
  );
}

export const fedDemoModule = defineModule({
  id: 'fed-demo',
  displayName: 'Federado',
  version: '0.0.0-e2e',
  basePath: '/fed-demo',
  navigation: [{ id: 'fed-demo', label: 'Federado', path: '/fed-demo', order: 900 }],
  routes: { private: [{ index: true, element: <FederatedPage /> }] },
});

export default fedDemoModule;
