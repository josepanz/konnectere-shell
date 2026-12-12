import { Outlet } from 'react-router';
import { Toaster } from '@konnectere/ui';

/** Raíz de todas las rutas (públicas y privadas): contenedor + toasts. */
export function RootLayout() {
  return (
    <>
      <Outlet />
      <Toaster />
    </>
  );
}
