import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadAuthFile } from '@/lib/http-client/download';
import { ApiError } from '@/types/api';
import type { MockInstance } from 'vitest';

/**
 * Скачивание файла с сессией (WP-9, F09-2): отказ хранит `code` бэкенда и текст вызывающего,
 * удача отдаёт имя из `Content-Disposition`.
 */

const auth = vi.hoisted(() => ({
  refresh: vi.fn(),
  fail: vi.fn(),
}));

vi.mock('@/lib/http-client/auth', () => ({
  requireLiveSession: () => Promise.resolve(),
  refreshCurrentSession: auth.refresh,
  handleAuthFailure: auth.fail,
  isLiveSession: (s: unknown) => s !== null,
}));

describe('downloadAuthFile', () => {
  let fetchSpy: MockInstance<typeof globalThis.fetch>;
  let names: string[];

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    names = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      names.push(this.download);
    });
    // Own spies to count revokes; a stubbed global is restored after each test
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: vi.fn(() => 'blob:x'),
        revokeObjectURL: vi.fn(),
      })
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the backend code and message of a refusal', async () => {
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ code: 'RIGHTS_FILE_OBJECT_MISSING', message: 'Gone' }), {
        status: 404,
      })
    );
    const error = await downloadAuthFile('/x', 'f.bin').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      statusCode: 404,
      error: 'RIGHTS_FILE_OBJECT_MISSING',
      message: 'Gone',
    });
  });

  it('uses the caller text when the refusal has no message', async () => {
    fetchSpy.mockResolvedValue(new Response('not json', { status: 502 }));
    await expect(downloadAuthFile('/x', 'f.bin', 'Не удалось скачать файл.')).rejects.toMatchObject(
      { statusCode: 502, message: 'Не удалось скачать файл.' }
    );
    fetchSpy.mockResolvedValue(new Response('not json', { status: 502 }));
    await expect(downloadAuthFile('/x', 'f.bin')).rejects.toMatchObject({
      message: 'Could not download the file.',
    });
  });

  it('retries once after the session refresh on 401 of an expired token', async () => {
    auth.refresh.mockReset().mockResolvedValue({ user: { id: 'u1' } });
    auth.fail.mockReset();
    fetchSpy
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('a,b', { status: 200 }));
    await downloadAuthFile('/x', 'core.csv');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(auth.refresh).toHaveBeenCalledTimes(1);
    expect(auth.fail).not.toHaveBeenCalled();
    expect(names).toEqual(['core.csv']);
  });

  it('signs out when the refreshed session is dead, without a second request', async () => {
    auth.refresh.mockReset().mockResolvedValue(null);
    auth.fail.mockReset();
    fetchSpy.mockResolvedValue(new Response('{}', { status: 401 }));
    await expect(downloadAuthFile('/x', 'f.bin')).rejects.toMatchObject({ statusCode: 401 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(auth.fail).toHaveBeenCalledTimes(1);
  });

  it('retries only once: a second 401 signs out', async () => {
    auth.refresh.mockReset().mockResolvedValue({ user: { id: 'u1' } });
    auth.fail.mockReset();
    fetchSpy.mockResolvedValue(new Response('{}', { status: 401 }));
    await expect(downloadAuthFile('/x', 'f.bin')).rejects.toMatchObject({ statusCode: 401 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(auth.fail).toHaveBeenCalledTimes(1);
    expect(names).toEqual([]);
  });

  it('saves under the Content-Disposition name, else under the fallback', async () => {
    fetchSpy.mockResolvedValue(
      new Response('a,b', {
        status: 200,
        headers: { 'content-disposition': 'attachment; filename="seo-core-war.csv"' },
      })
    );
    await downloadAuthFile('/x', 'fallback.csv');
    fetchSpy.mockResolvedValue(new Response('a,b', { status: 200 }));
    await downloadAuthFile('/x', 'fallback.csv');
    expect(names).toEqual(['seo-core-war.csv', 'fallback.csv']);
  });

  it('releases the object URL later, not inside the click that starts the save', async () => {
    vi.useFakeTimers();
    try {
      fetchSpy.mockResolvedValue(new Response('a,b', { status: 200 }));
      await downloadAuthFile('/x', 'f.csv');
      expect(names).toEqual(['f.csv']);
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      await vi.runAllTimersAsync();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    } finally {
      vi.useRealTimers();
    }
  });
});
