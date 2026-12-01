import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addSeoKeyword,
  bulkUpdateSeoKeywords,
  downloadSeoCoreCsv,
  getSeoCore,
  seedSeoCore,
  updateSeoKeyword,
} from '@/api/endpoints/admin/seoCore';

/** F09-2: методы и пути ручек ядра — `books/src/modules/seo-core/seo-core.controller.ts`. */

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  download: vi.fn(),
}));

vi.mock('@/lib/http-client', () => ({
  httpGetAuth: http.get,
  httpPostAuth: http.post,
  httpPatchAuth: http.patch,
  downloadAuthFile: http.download,
}));

describe('seoCore endpoints', () => {
  beforeEach(() => {
    for (const fn of Object.values(http)) fn.mockReset().mockResolvedValue({});
  });

  it('reads the core of the version, the id encoded', async () => {
    await getSeoCore('v/1');
    expect(http.get).toHaveBeenCalledWith('/admin/versions/v%2F1/seo-core');
  });

  it('adds and moves in bulk under the version', async () => {
    await addSeoKeyword('v1', { phrase: 'a', target: 'summary' });
    expect(http.post).toHaveBeenCalledWith('/admin/versions/v1/seo-core/keywords', {
      phrase: 'a',
      target: 'summary',
    });
    await bulkUpdateSeoKeywords('v1', { ids: ['k1'], target: 'excluded' });
    expect(http.post).toHaveBeenLastCalledWith('/admin/versions/v1/seo-core/keywords/bulk', {
      ids: ['k1'],
      target: 'excluded',
    });
  });

  it('seeds the core with POST on the version, empty body', async () => {
    await seedSeoCore('v1');
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith('/admin/versions/v1/seo-core/seed', {});
  });

  it('moves one keyword with PATCH on the keyword path', async () => {
    await updateSeoKeyword('k1', { target: 'analysis' });
    expect(http.patch).toHaveBeenCalledTimes(1);
    expect(http.patch).toHaveBeenCalledWith('/admin/seo-keywords/k1', { target: 'analysis' });
  });

  it('downloads the CSV through the authorised download', async () => {
    await downloadSeoCoreCsv('v1');
    expect(http.download).toHaveBeenCalledWith(
      '/admin/versions/v1/seo-core/export.csv',
      'seo-core-v1.csv'
    );
  });
});
