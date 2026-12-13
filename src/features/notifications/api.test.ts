import { describe, expect, it, vi } from 'vitest';
import { makeHttp } from '@/test/render';
import { SILENT_HEADER } from '@/lib/api';
import { createNotificationsApi } from './api';

describe('createNotificationsApi', () => {
  it('arma las peticiones del contrato, siempre en modo silencioso', async () => {
    const http = makeHttp({ get: vi.fn(async () => ({})) as never });
    const api = createNotificationsApi(http);
    await api.unreadCount();
    await api.vapidPublicKey();
    await api.subscribePush({ kind: 'webpush' });
    await api.unsubscribePush('session');
    const silent = { headers: { [SILENT_HEADER]: '1' } };
    expect(http.get).toHaveBeenCalledWith('/notifications/me/unread-count', silent);
    expect(http.get).toHaveBeenCalledWith('/push/vapid-public-key', silent);
    expect(http.post).toHaveBeenCalledWith('/push/subscriptions', { kind: 'webpush' }, silent);
    expect(http.post).toHaveBeenCalledWith(
      '/push/subscriptions/unsubscribe',
      { scope: 'session' },
      silent,
    );
  });
});
