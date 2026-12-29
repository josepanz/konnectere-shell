# Stack

TypeScript 7 (o 6.x en paquetes con tooling incompatible, ver ADR de stack), ESLint 10 + typescript-eslint,
Vitest 5, Zod 4, React 19 + React Router 8 + Vite 8 (front), NestJS 12 + ioredis (BFF), Prisma/PostgreSQL 18,
Redis 8, Keycloak (IdP de ejemplo en dev). Estilos con Tailwind 4 y componentes de `@konnectere/ui` (Radix).
Gestor: pnpm 12. Runtime: Node 24. Contenedores: Docker multi-stage; k8s con kustomize.
Los paquetes se publican como `@konnectere/konnectere-*` y se consumen con alias `@konnectere/*`.

<!-- konnectere:keep -->

## Específico del shell

Vite 8 (app, no librería), React 19.3, React Router 8.5 (data router), TanStack Query 5, Tailwind 4.3,
`@konnectere/ui`, `@konnectere/contracts` (>= 1.2.0), `@konnectere/auth-web`, `@module-federation/vite` (opcional),
MSW 3 (mocks y e2e), Playwright, nginx-unprivileged.
