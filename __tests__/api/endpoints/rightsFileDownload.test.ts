import { beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadRightsFile, downloadRightsReportPdf } from '@/api/endpoints/admin/rights-files';

/**
 * F09-2: скачивание файлов прав (WP-9) идёт общим `downloadAuthFile` — с русским текстом отказа
 * панелей прав, а не английским умолчанием общего клиента.
 */

const client = vi.hoisted(() => ({ downloadAuthFile: vi.fn() }));

vi.mock('@/lib/http-client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  downloadAuthFile: client.downloadAuthFile,
}));

describe('downloadRightsFile', () => {
  beforeEach(() => client.downloadAuthFile.mockReset().mockResolvedValue(undefined));

  it('keeps the Russian failure text of the rights panels', async () => {
    await downloadRightsFile('/admin/rights/files/f1', 'file.pdf');
    expect(client.downloadAuthFile).toHaveBeenCalledTimes(1);
    expect(client.downloadAuthFile).toHaveBeenCalledWith(
      '/admin/rights/files/f1',
      'file.pdf',
      'Не удалось скачать файл.'
    );
  });

  it('downloads the report PDF of an import under its own name', async () => {
    await downloadRightsReportPdf('imp1');
    expect(client.downloadAuthFile).toHaveBeenCalledTimes(1);
    expect(client.downloadAuthFile).toHaveBeenCalledWith(
      '/admin/rights/review-imports/imp1/report-pdf',
      'rights-report-imp1.pdf',
      'Не удалось скачать файл.'
    );
  });
});
