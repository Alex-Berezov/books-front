import { http, HttpResponse } from 'msw';
import { describe, it, expect, vi } from 'vitest';
import {
  getAllPublicAudioChapters,
  getServerAudioChaptersPage,
  recordView,
} from '@/api/endpoints/public-audio';
import { PUBLIC_REVALIDATE_SECONDS } from '@/lib/constants/cache';
import { ApiError } from '@/types/api';
import { server } from '../../msw/server';

describe('public audio endpoints', () => {
  describe('recordView', () => {
    it('POSTs { bookVersionId, source } to /views with source="audio"', async () => {
      let seenBody: unknown = null;
      server.use(
        http.post('http://localhost:5000/api/views', async ({ request }) => {
          seenBody = await request.json();
          return new HttpResponse(null, { status: 204 });
        })
      );

      await recordView({ bookVersionId: 'ver-123', source: 'audio' });

      expect(seenBody).toEqual({ bookVersionId: 'ver-123', source: 'audio' });
    });
  });
});

const AUDIO_URL = 'http://localhost:5000/api/versions/:versionId/audio-chapters';

describe('полный список аудиоглав (LEGACY-504)', () => {
  const chapters = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({ id: `a${from + i}`, number: from + i }));

  /** Отдаёт заданные страницы и запоминает запросы; `limit` ручки - не больше 100. */
  const servePages = (total: number, pages: Record<number, { id: string }[] | number>) => {
    const seen: { page: string | null; limit: string | null; country: string | null }[] = [];
    server.use(
      http.get(AUDIO_URL, ({ request }) => {
        const params = new URL(request.url).searchParams;
        seen.push({
          page: params.get('page'),
          limit: params.get('limit'),
          country: request.headers.get('X-Visitor-Country'),
        });
        const page = Number(params.get('page'));
        const body = pages[page];
        if (typeof body === 'number') {
          return HttpResponse.json({ statusCode: body, message: 'x' }, { status: body });
        }
        return HttpResponse.json({ items: body, total, page, limit: 100 });
      })
    );
    return seen;
  };

  // 🔴 Раньше плеер брал одну страницу в 100 глав: глава 101+ не открывалась.
  it('плеер собирает все страницы по 100: 250 глав - три запроса', async () => {
    const seen = servePages(250, {
      1: chapters(1, 100),
      2: chapters(101, 200),
      3: chapters(201, 250),
    });

    const items = await getAllPublicAudioChapters('ver-1');

    expect(items.map((c) => c.number)).toEqual(chapters(1, 250).map((c) => c.number));
    expect(seen).toEqual([
      { page: '1', limit: '100', country: null },
      { page: '2', limit: '100', country: null },
      { page: '3', limit: '100', country: null },
    ]);
  });

  it('451 - один запрос, ApiError доходит необёрнутым', async () => {
    const seen = servePages(0, { 1: 451 });

    const error = await getAllPublicAudioChapters('ver-1').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ statusCode: 451 });
    expect(seen).toHaveLength(1);
  });

  it('отказ страницы 2 - отказ, а не первые 100 глав; повтора внутри обхода нет', async () => {
    const seen = servePages(150, { 1: chapters(1, 100), 2: 503 });

    await expect(getAllPublicAudioChapters('ver-1')).rejects.toMatchObject({ statusCode: 503 });
    expect(seen).toHaveLength(2);
  });

  it('отмена останавливает обход: следующая страница не грузится', async () => {
    const controller = new AbortController();
    const seen: number[] = [];
    server.use(
      http.get(AUDIO_URL, ({ request }) => {
        seen.push(Number(new URL(request.url).searchParams.get('page')));
        controller.abort();
        return HttpResponse.json({ items: chapters(1, 100), total: 250, page: 1, limit: 100 });
      })
    );

    await expect(getAllPublicAudioChapters('ver-1', controller.signal)).rejects.toThrow();
    expect(seen).toEqual([1]);
  });

  it('усечённая страница - отказ', async () => {
    servePages(150, { 1: chapters(1, 100), 2: [] });

    await expect(getAllPublicAudioChapters('ver-1')).rejects.toThrow(/выдача усечена/);
  });

  it('повтор строки при сдвиге страниц не засчитывается за полноту', async () => {
    servePages(150, { 1: chapters(1, 100), 2: chapters(100, 149) });

    await expect(getAllPublicAudioChapters('ver-1')).rejects.toThrow(/уникальных строк 149 из 150/);
  });

  it('серверная страница: страна «неизвестна» (XX) и запрошенный номер страницы', async () => {
    const seen = servePages(102, { 2: chapters(101, 102) });

    const response = await getServerAudioChaptersPage('ver-1', 2);

    expect(response).toEqual({
      items: chapters(101, 102),
      pagination: { total: 102, page: 2, limit: 100 },
    });
    expect(seen).toEqual([{ page: '2', limit: '100', country: 'XX' }]);
  });

  /**
   * LEGACY-369: статический сторож `publicCacheMode.test.ts` значения не сверяет; msw для этого
   * не годится - опции Next до сервера не доезжают, поэтому мок слоя.
   */
  it('плеер и серверная страница передают шаг ревалидации публичного чтения', async () => {
    vi.resetModules();
    const httpGet = vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
    vi.doMock('@/lib/http', () => ({
      httpGet,
      buildLangPath: (l: string, p: string) => `/${l}${p}`,
    }));

    try {
      const fresh = await import('@/api/endpoints/public-audio');
      await fresh.getAllPublicAudioChapters('ver-1');
      await fresh.getServerAudioChaptersPage('ver-1', 1);

      expect(httpGet).toHaveBeenCalledTimes(2);
      for (const [, options] of httpGet.mock.calls) {
        expect(options).toMatchObject({ next: { revalidate: PUBLIC_REVALIDATE_SECONDS } });
      }
    } finally {
      vi.doUnmock('@/lib/http');
      vi.resetModules();
    }
  });
});
