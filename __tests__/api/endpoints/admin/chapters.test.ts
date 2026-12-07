import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getChapters, updateChapter } from '@/api/endpoints/admin/chapters';
import { ApiError } from '@/types/api';
import { MSW_PROXY_SESSION_TOKEN } from '../../../msw/handlers';
import { server } from '../../../msw/server';

// A live session lets httpXxxAuth pass its 401-before-network check; the token itself is set
// by the server proxy (the MSW stub stands in for it), not by the browser (`LEGACY-465`).
vi.mock('next-auth/react', () => ({
  getSession: vi.fn(() => Promise.resolve({ user: { id: 'u1' }, expires: '2099-01-01' })),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

const API_BASE = 'http://localhost:5000/api';

describe('admin chapters endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Публичный маршрут отвечает только по опубликованным версиям и на черновике отдаёт
   * `404 Book version not found` — то есть ровно на том состоянии, в котором главы и наполняют.
   */
  it('reads the list from the admin route so drafts are listed too', async () => {
    let seenUrl = '';
    let seenAuth: string | null = null;
    server.use(
      http.get(`${API_BASE}/admin/versions/:id/chapters`, ({ request }) => {
        seenUrl = request.url;
        seenAuth = request.headers.get('authorization');
        return HttpResponse.json({
          items: [{ id: 'c1', number: 1, title: 'Глава 1', content: '...' }],
          pagination: { page: 1, limit: 1, total: 1, totalPages: 1 },
        });
      })
    );

    const result = await getChapters('ver-42');

    expect(result.items).toHaveLength(1);
    expect(seenUrl).toContain('/admin/versions/ver-42/chapters');
    expect(seenUrl).not.toContain('/api/versions/ver-42/chapters');
    // Токен ставит серверный прокси из сессии, браузер его не шлёт (`LEGACY-465`): заглушка
    // прокси отказывает без её заголовка и на токене из браузера.
    expect(seenAuth).toBe(`Bearer ${MSW_PROXY_SESSION_TOKEN}`);
  });

  // LEGACY-501: the check lives in the body, the refusal code in the root of the real 409 body.
  it('sends expectedUpdatedAt in the PATCH body and keeps the code of a 409', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.patch(`${API_BASE}/chapters/c1`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(
          { statusCode: 409, error: 'Conflict', code: 'RECORD_CHANGED', message: 'changed' },
          { status: 409 }
        );
      })
    );
    const data = { title: 'T', expectedUpdatedAt: '2026-12-08T10:00:00.000Z' };

    const failure = await updateChapter('c1', data).catch((e: unknown) => e);

    expect(bodies).toEqual([data]);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).data?.code).toBe('RECORD_CHANGED');
  });
});
