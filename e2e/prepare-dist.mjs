// Genera en dist-e2e los registros de remotes que usa e2e/federation.spec.ts (nunca van a public/: no se despliegan).
import { mkdirSync, writeFileSync } from 'node:fs';

const dir = new URL('../dist-e2e/config/', import.meta.url);
mkdirSync(dir, { recursive: true });
const registries = {
  'remotes-up.json': [
    { id: 'fed-demo', url: 'http://localhost:4175/remoteEntry.js', enabled: true },
  ],
  'remotes-down.json': [
    { id: 'fed-demo', url: 'http://localhost:4199/remoteEntry.js', enabled: true },
  ],
  'remotes-invalid.json': [{ id: 'X', url: 'no-es-url', enabled: true }],
};
for (const [file, body] of Object.entries(registries)) {
  writeFileSync(new URL(file, dir), JSON.stringify(body, null, 2));
}
