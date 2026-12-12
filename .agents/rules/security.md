# Seguridad

- Nunca commitear secretos, tokens, contraseñas reales ni hosts internos. Usar `.env.example` con valores falsos.
- El token de acceso jamás se expone al browser ni se guarda en localStorage.
- Validar toda entrada externa (zod en el borde). Consultas parametrizadas; sin SQL concatenado.
- Mutaciones protegidas con CSRF double-submit y permisos explícitos (`@RequirePermissions`).
- Los errores hacia el cliente no filtran trazas ni detalles internos.
- Contenedores non-root, filesystem de sólo lectura, límites de recursos en k8s.
- Dependencias: `pnpm audit` periódico; versiones fijadas en el lockfile.

<!-- konnectere:keep -->

## Específico del shell

- Un enlace de notificación sólo puede ser una ruta interna o http(s) (`noopener,noreferrer`); nunca `javascript:`.
- La CSP no permite `unsafe-eval`; los orígenes de remotes salen de `remotes.json` con validación estricta de formato.
- El token de GitHub Packages entra al build como secret (`--secret id=npm_token`), nunca como ARG ni en el `.npmrc` del repo.
