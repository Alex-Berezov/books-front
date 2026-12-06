import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createBookFaqItem,
  deleteBookFaqItem,
  getBookFaq,
  markBookFaqItemRead,
  reorderBookFaq,
  updateBookFaqItem,
} from '@/api/endpoints/admin/bookFaq';
import { getFaqWrite, getFaqWriteEstimate, startFaqWrite } from '@/api/endpoints/admin/seoCore';

/**
 * F09-7: методы и пути ручек пар FAQ — `books/src/modules/book-faq/book-faq.controller.ts`
 * (`@Controller('admin')`), хода «Write FAQ» — `content-draft.controller.ts`
 * (`versions/:id/drafts/faq_write[/estimate]`). Id кодируется в каждом адресе.
 */

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  download: vi.fn(),
}));

vi.mock('@/lib/http-client', () => ({
  httpGetAuth: http.get,
  httpPostAuth: http.post,
  httpPutAuth: http.put,
  httpPatchAuth: http.patch,
  httpDeleteAuth: http.delete,
  downloadAuthFile: http.download,
}));

describe('bookFaq endpoints', () => {
  beforeEach(() => {
    for (const fn of Object.values(http)) fn.mockReset().mockResolvedValue({});
  });

  it('lists and adds under the version, the id encoded', async () => {
    await getBookFaq('v/1');
    expect(http.get).toHaveBeenCalledWith('/admin/versions/v%2F1/faq');
    const body = { question: 'Who?', answer: 'Him.', isSpoiler: true };
    await createBookFaqItem('v/1', body);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith('/admin/versions/v%2F1/faq', body);
  });

  it('reorders by PUT faq/order with the full set of ids', async () => {
    await reorderBookFaq('v1', { ids: ['b', 'a'] });
    expect(http.put).toHaveBeenCalledTimes(1);
    expect(http.put).toHaveBeenCalledWith('/admin/versions/v1/faq/order', { ids: ['b', 'a'] });
  });

  it('edits by PATCH and marks read by POST under faq-items/:id', async () => {
    await updateBookFaqItem('i/1', { answer: 'New.' });
    expect(http.patch).toHaveBeenCalledWith('/admin/faq-items/i%2F1', { answer: 'New.' });
    await markBookFaqItemRead('i/1');
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith('/admin/faq-items/i%2F1/read');
  });

  // 204 без тела: вызов с явным `<void>` (T104l) и без разбора ответа — промис отдаёт undefined.
  it('deletes by DELETE faq-items/:id and resolves to nothing', async () => {
    http.delete.mockResolvedValue(undefined);
    await expect(deleteBookFaqItem('i/1')).resolves.toBeUndefined();
    expect(http.delete).toHaveBeenCalledTimes(1);
    expect(http.delete).toHaveBeenCalledWith('/admin/faq-items/i%2F1');
    expect(http.get).not.toHaveBeenCalled();
    expect(http.post).not.toHaveBeenCalled();
  });

  it('the FAQ run: estimate, state and start under drafts/faq_write', async () => {
    await getFaqWriteEstimate('v/1');
    expect(http.get).toHaveBeenCalledWith('/admin/versions/v%2F1/drafts/faq_write/estimate');
    await getFaqWrite('v/1');
    expect(http.get).toHaveBeenLastCalledWith('/admin/versions/v%2F1/drafts/faq_write');
    await startFaqWrite('v/1', { limitUsd: '0.5' });
    expect(http.post).toHaveBeenCalledWith('/admin/versions/v%2F1/drafts/faq_write', {
      limitUsd: '0.5',
    });
  });
});
