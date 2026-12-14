import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addSeoKeyword,
  bulkUpdateSeoKeywords,
  downloadSeoCoreCsv,
  getSeoCore,
  getSeoCoreWrite,
  getSeoCoreWriteEstimate,
  getSeoMetaWrite,
  getSeoMetaWriteEstimate,
  startSeoCoreWrite,
  startSeoMetaWrite,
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

  // F09-3: ручки затравки нет; ход «Build SEO core» — по образцу соседних ходов (Q1).
  it('the SEO core run: estimate, state and start under drafts/seo_core_write', async () => {
    await getSeoCoreWriteEstimate('v/1');
    expect(http.get).toHaveBeenCalledWith('/admin/versions/v%2F1/drafts/seo_core_write/estimate');
    await getSeoCoreWrite('v1');
    expect(http.get).toHaveBeenLastCalledWith('/admin/versions/v1/drafts/seo_core_write');
    await startSeoCoreWrite('v1', { limitUsd: '1' });
    expect(http.post).toHaveBeenCalledWith('/admin/versions/v1/drafts/seo_core_write', {
      limitUsd: '1',
    });
  });

  // F09-6: ход «Generate meta from core» — `content-draft.controller.ts` (`@Controller('admin')`,
  // `versions/:id/drafts/seo_meta_write[/estimate]`), id версии кодируется в каждом адресе.
  it('the meta run: estimate, state and start under drafts/seo_meta_write, the id encoded', async () => {
    await getSeoMetaWriteEstimate('v/1');
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith('/admin/versions/v%2F1/drafts/seo_meta_write/estimate');
    await getSeoMetaWrite('v/1');
    expect(http.get).toHaveBeenCalledTimes(2);
    expect(http.get).toHaveBeenLastCalledWith('/admin/versions/v%2F1/drafts/seo_meta_write');
    await startSeoMetaWrite('v/1', { limitUsd: '0.5' });
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith('/admin/versions/v%2F1/drafts/seo_meta_write', {
      limitUsd: '0.5',
    });
    // F09-9 п.7b: ход «только мета» — флаг строкой запроса оценки и полем тела старта.
    await getSeoMetaWriteEstimate('v/1', true);
    expect(http.get).toHaveBeenLastCalledWith(
      '/admin/versions/v%2F1/drafts/seo_meta_write/estimate?metaOnly=true'
    );
    await startSeoMetaWrite('v/1', { metaOnly: true });
    expect(http.post).toHaveBeenLastCalledWith('/admin/versions/v%2F1/drafts/seo_meta_write', {
      metaOnly: true,
    });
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
