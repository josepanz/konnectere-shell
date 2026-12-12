import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadRemote, registerRemotes } from '@module-federation/runtime';
import { federationLoader } from './runtime-loader';

vi.mock('@module-federation/runtime', () => ({
  registerRemotes: vi.fn(),
  loadRemote: vi.fn(),
}));

describe('federationLoader', () => {
  beforeEach(() => vi.clearAllMocks());

  it('registra el remote como ESM (type module) y devuelve el default export de ./module', async () => {
    const manifest = { id: 'crm' };
    vi.mocked(loadRemote).mockResolvedValue({ default: manifest });
    const result = await federationLoader({
      id: 'crm',
      url: 'https://cdn.example.com/crm/remoteEntry.js',
      enabled: true,
    });
    // @module-federation/vite emite el remoteEntry como ESM: sin `type: 'module'` el navegador falla con
    // «Cannot use import statement outside a module».
    expect(registerRemotes).toHaveBeenCalledWith(
      [{ name: 'crm', entry: 'https://cdn.example.com/crm/remoteEntry.js', type: 'module' }],
      { force: true },
    );
    expect(loadRemote).toHaveBeenCalledWith('crm/module');
    expect(result).toBe(manifest);
  });

  it('si el remote no expone ./module devuelve undefined', async () => {
    vi.mocked(loadRemote).mockResolvedValue(undefined);
    await expect(
      federationLoader({ id: 'x', url: 'https://cdn.example.com/x/remoteEntry.js', enabled: true }),
    ).resolves.toBeUndefined();
  });
});
