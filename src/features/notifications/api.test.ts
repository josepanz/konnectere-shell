import { describe, expect, it, vi } from 'vitest';
import { makeHttp } from '@/test/render';
import { SILENT_HEADER } from '@/lib/api';
import { createNotificationsApi } from './api';

describe('createNotificationsApi', () => {
  it('arma las peticiones del contrato, siempre en modo silencioso', async () => {
    const http = makeHttp({
      get: vi.fn(async () => ({})) as never,
    });
    const api = createNotificationsApi(http);
    await api.list({ cursor: 'c1', limit: 5, unread: true });
    await api.list({});
    await api.unreadCount();
    await api.markRead('a/b');
    await api.markAllRead();
    await api.remove('n1');
    await api.vapidPublicKey();
    await api.subscribePush({ kind: 'webpush' });
    const silent = { headers: { [SILENT_HEADER]: '1' } };
    expect(http.get).toHaveBeenCalledWith('/notifications/me', {
      ...silent,
      query: { cursor: 'c1', limit: 5, unread: true },
    });
    expect(http.get).toHaveBeenCalledWith('/notifications/me', { ...silent, query: { limit: 20 } });
    expect(http.get).toHaveBeenCalledWith('/notifications/me/unread-count', silent);
    expect(http.post).toHaveBeenCalledWith('/notifications/me/a%2Fb/read', undefined, silent);
    expect(http.post).toHaveBeenCalledWith('/notifications/me/read-all', undefined, silent);
    expect(http.delete).toHaveBeenCalledWith('/notifications/me/n1', silent);
    expect(http.get).toHaveBeenCalledWith('/push/vapid-public-key', silent);
    expect(http.post).toHaveBeenCalledWith('/push/subscriptions', { kind: 'webpush' }, silent);
  });
});
