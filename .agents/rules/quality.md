# Calidad

Definition of Done de todo cambio:

1. `pnpm lint` sin errores.
2. `pnpm typecheck` sin errores.
3. `pnpm test` en verde, con tests nuevos para la lógica nueva (casos felices y bordes).
4. `pnpm build` en verde.
5. `node scripts/check-forbidden.mjs` (si existe) sin coincidencias.
6. Commits convencionales; PR con descripción y checklist.

Los tests no dependen de red ni de servicios externos (mockear fetch, Redis y el proveedor de identidad).

<!-- konnectere:keep -->

## Específico del shell

- Cobertura de líneas >= 80% (Vitest). Los tests cubren composición por permisos, aislamiento por módulo,
  validación de manifests, env inválido, notificaciones con SSE simulado y remotes caídos.
- `pnpm e2e` (Playwright + MSW) debe pasar; los specs `@real` sólo corren con `E2E_REAL=true`.
- Cambios de nginx o del entrypoint: probar la imagen (`docker build` y `curl /` y `/config/env.js`).
