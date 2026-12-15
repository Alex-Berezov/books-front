import { onlineManager } from '@tanstack/react-query';
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReadContentTab } from '@/components/admin/books/ReadContentTab';
import { useReadContentTab } from '@/components/admin/books/ReadContentTab/useReadContentTab';
import { ApiError } from '@/types/api';

const mocks = vi.hoisted(() => ({
  cached: [] as unknown[],
  refetch: vi.fn(),
  update: vi.fn(),
  fetching: false,
  enqueueSnackbar: vi.fn(),
  closeSnackbar: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('notistack', () => ({
  useSnackbar: () => ({
    enqueueSnackbar: mocks.enqueueSnackbar,
    closeSnackbar: mocks.closeSnackbar,
  }),
}));
vi.mock('@/components/admin/common/AdminRichTextEditor', () => ({
  AdminRichTextEditor: () => null,
}));
vi.mock('@/api/hooks', () => {
  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });
  const remove = () => ({ mutateAsync: mocks.delete, isPending: false });
  return {
    useChapters: () => ({
      data: { items: mocks.cached },
      error: null,
      isLoading: false,
      isFetching: mocks.fetching,
      refetch: mocks.refetch,
    }),
    useCreateChapter: mutation,
    useUpdateChapter: () => ({ mutateAsync: mocks.update, isPending: false }),
    useDeleteChapter: remove,
  };
});

const chapter = (content: string, updatedAt: string) => ({
  id: 'c1',
  number: 1,
  title: 'T',
  content,
  updatedAt,
});
const old = chapter('old text', '2026-12-08T09:00:00.000Z');
const fresh = chapter('text written by someone else', '2026-12-08T10:00:00.000Z');

const answer = (items: unknown[], status = 'success', dataUpdatedAt = Date.now()) => ({
  status,
  dataUpdatedAt,
  data: { items },
});
const renderTab = () =>
  renderHook(({ versionId }) => useReadContentTab({ versionId }), {
    initialProps: { versionId: 'v1' },
  });
const warning = (text: RegExp) => [expect.stringMatching(text), { variant: 'warning' }];

/** LEGACY-501: a save of an opened chapter must not silently overwrite someone else's text. */
describe('editing a chapter', () => {
  beforeEach(() => {
    mocks.cached = [old];
    mocks.fetching = false;
    mocks.refetch.mockReset().mockImplementation(async () => answer([fresh]));
    mocks.update.mockReset();
    mocks.enqueueSnackbar.mockReset();
    mocks.closeSnackbar.mockReset();
    mocks.delete.mockReset();
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it('opens the freshly read chapter, not the cached copy', async () => {
    const { result } = renderTab();
    await act(() => result.current.handleEditChapter('c1'));

    expect(result.current.isModalOpen).toBe(true);
    expect(result.current.editingChapter?.content).toBe(fresh.content);
  });

  it.each([
    ['a failed reload', () => answer([old], 'error'), 1],
    ['a cancelled reload that returns the old cache', () => answer([old], 'success', 1), 2],
  ])('does not open over %s', async (_name, reply, calls) => {
    mocks.refetch.mockImplementation(async () => reply());
    const { result } = renderTab();
    await act(() => result.current.handleEditChapter('c1'));

    expect(mocks.refetch).toHaveBeenCalledTimes(calls);
    expect(result.current.isModalOpen).toBe(false);
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([warning(/could not be reloaded/)]);
  });

  it('says that a chapter deleted meanwhile is gone', async () => {
    mocks.refetch.mockImplementation(async () => answer([]));
    const { result } = renderTab();
    await act(() => result.current.handleEditChapter('c1'));

    expect(result.current.isModalOpen).toBe(false);
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([warning(/no longer exists/)]);
  });

  it('warns offline instead of waiting for the network', async () => {
    onlineManager.setOnline(false);
    const { result } = renderTab();
    await act(() => result.current.handleEditChapter('c1'));

    expect(mocks.refetch).not.toHaveBeenCalled();
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([warning(/could not be reloaded/)]);
  });

  it('opens the dialog from the Edit button of the list', async () => {
    render(<ReadContentTab versionId="v1" />);
    await userEvent.click(screen.getByRole('button', { name: /Edit/ }));

    expect(await screen.findByDisplayValue('T')).toBeInTheDocument();
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });

  it('a click refused offline also drops the earlier click still waiting for its answer', async () => {
    let reply: (value: unknown) => void = () => undefined;
    mocks.refetch.mockImplementation(() => new Promise((resolve) => (reply = resolve)));
    const { result } = renderTab();

    let first = Promise.resolve();
    act(() => {
      first = result.current.handleEditChapter('c1');
    });
    onlineManager.setOnline(false);
    await act(() => result.current.handleEditChapter('c1'));
    await act(async () => {
      reply(answer([fresh]));
      await first;
    });

    expect(result.current.isModalOpen).toBe(false);
  });

  it('shows Edit as loading, keeps it focusable and does not read again during a reload', async () => {
    mocks.fetching = true;
    render(<ReadContentTab versionId="v1" />);
    const edit = screen.getByRole('button', { name: /Edit/ });
    expect(edit).toHaveClass('ant-btn-loading');
    expect(edit).toBeEnabled();
    await userEvent.click(edit);

    const { result } = renderTab();
    await act(() => result.current.handleEditChapter('c1'));
    expect(mocks.refetch).not.toHaveBeenCalled();
    expect(result.current.isModalOpen).toBe(false);
  });

  it.each(['add', 'delete', 'version'] as const)(
    'ignores a late answer after the user moved on: %s',
    async (move) => {
      let reply: (value: unknown) => void = () => undefined;
      mocks.refetch.mockImplementation(() => new Promise((resolve) => (reply = resolve)));
      const { result, rerender } = renderTab();

      let edit = Promise.resolve();
      act(() => {
        edit = result.current.handleEditChapter('c1');
      });
      act(() => {
        if (move === 'add') result.current.handleAddChapter();
        if (move === 'delete') result.current.handleDeleteChapter('c1');
      });
      if (move === 'version') rerender({ versionId: 'v2' });
      await act(async () => {
        reply(answer([fresh]));
        await edit;
      });

      expect(result.current.editingChapter).toBeUndefined();
      expect(result.current.isModalOpen).toBe(move === 'add');
    }
  );

  it('keeps the dialog on 409 and sends the opened updatedAt again, not the one of the list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.update.mockRejectedValue(
      new ApiError({ statusCode: 409, message: 'x', data: { code: 'RECORD_CHANGED' } })
    );
    const { result, rerender } = renderTab();
    await act(() => result.current.handleEditChapter('c1'));
    const save = () => result.current.handleSaveChapter({ title: 'T', content: 'mine', number: 1 });

    await act(save);
    mocks.cached = [chapter('newer', '2026-12-08T11:00:00.000Z')];
    rerender({ versionId: 'v1' });
    await act(save);

    expect(result.current.isModalOpen).toBe(true);
    expect(result.current.editingChapter).toEqual(fresh);
    expect(mocks.update.mock.calls.map(([v]) => v.data.expectedUpdatedAt)).toEqual([
      fresh.updatedAt,
      fresh.updatedAt,
    ]);
    expect(mocks.enqueueSnackbar).toHaveBeenCalledWith(
      expect.stringMatching(/has changed since you opened it/),
      { variant: 'error', autoHideDuration: 20_000 }
    );
  });

  describe('notice of a changed chapter', () => {
    const changed = () =>
      new ApiError({ statusCode: 409, message: 'x', data: { code: 'RECORD_CHANGED' } });
    const save = (r: ReturnType<typeof renderTab>['result']) => () =>
      r.current.handleSaveChapter({ title: 'T', content: 'mine', number: 1 });

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      mocks.enqueueSnackbar.mockReturnValueOnce('k1').mockReturnValueOnce('k2');
    });

    it('closes the earlier notice when a retry fails again, so they do not pile up', async () => {
      mocks.update.mockRejectedValue(changed());
      const { result } = renderTab();
      await act(() => result.current.handleEditChapter('c1'));
      await act(save(result));
      expect(mocks.closeSnackbar).not.toHaveBeenCalled();
      await act(save(result));

      expect(mocks.closeSnackbar.mock.calls).toEqual([['k1']]);
    });

    it('closes the notice when a later save succeeds', async () => {
      mocks.update.mockRejectedValueOnce(changed()).mockResolvedValueOnce({});
      const { result } = renderTab();
      await act(() => result.current.handleEditChapter('c1'));
      await act(save(result));
      await act(save(result));

      expect(mocks.closeSnackbar.mock.calls).toEqual([['k1']]);
    });

    it('closes the notice when the retry fails for another reason', async () => {
      mocks.update
        .mockRejectedValueOnce(changed())
        .mockRejectedValueOnce(new ApiError({ statusCode: 400, message: 'Bad' }));
      const { result } = renderTab();
      await act(() => result.current.handleEditChapter('c1'));
      await act(save(result));
      await act(save(result));

      expect(mocks.closeSnackbar.mock.calls).toEqual([['k1']]);
    });

    it('says briefly that a save answered after the tab left the version was not applied', async () => {
      let reject: (e: unknown) => void = () => undefined;
      mocks.update.mockImplementation(() => new Promise((_ok, no) => (reject = no)));
      const { result, rerender } = renderTab();
      await act(() => result.current.handleEditChapter('c1'));
      let pending: Promise<void> = Promise.resolve();
      act(() => {
        pending = save(result)();
      });
      rerender({ versionId: 'v2' });
      await act(async () => {
        reject(changed());
        await pending;
      });

      expect(mocks.enqueueSnackbar.mock.calls).toEqual([
        ['The chapter save was not applied: the chapter had changed.', { variant: 'error' }],
      ]);
      expect(mocks.closeSnackbar).not.toHaveBeenCalled();
    });

    it('closes the notice of an overlapping save before showing the next one', async () => {
      const rejects: Array<(e: unknown) => void> = [];
      mocks.update.mockImplementation(() => new Promise((_ok, no) => rejects.push(no)));
      const { result } = renderTab();
      await act(() => result.current.handleEditChapter('c1'));
      let first: Promise<void> = Promise.resolve();
      let second: Promise<void> = Promise.resolve();
      act(() => {
        first = save(result)();
        second = save(result)();
      });
      await act(async () => {
        rejects[0](changed());
        await first;
        rejects[1](changed());
        await second;
      });

      expect(mocks.closeSnackbar.mock.calls).toEqual([['k1']]);
    });

    it('closes the notice when the tab moves to another version', async () => {
      mocks.update.mockRejectedValue(changed());
      const { result, rerender } = renderTab();
      await act(() => result.current.handleEditChapter('c1'));
      await act(save(result));
      rerender({ versionId: 'v2' });

      expect(mocks.closeSnackbar.mock.calls).toEqual([['k1']]);
    });
  });

  describe('deleting a chapter', () => {
    it('says why a refused deletion did not happen and keeps the confirmation open', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      mocks.delete.mockRejectedValue(
        new ApiError({ statusCode: 409, message: 'Chapter is in use' })
      );
      const { result } = renderTab();
      act(() => result.current.handleDeleteChapter('c1'));
      await act(() => result.current.handleConfirmDelete());

      expect(mocks.enqueueSnackbar).toHaveBeenCalledTimes(1);
      expect(mocks.enqueueSnackbar).toHaveBeenCalledWith('Chapter is in use', { variant: 'error' });
      expect(result.current.isDeleteModalOpen).toBe(true);
    });

    it('leaves a server failure to the global toast, without a second one', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      mocks.delete.mockRejectedValue(new ApiError({ statusCode: 503, message: 'Down' }));
      const { result } = renderTab();
      act(() => result.current.handleDeleteChapter('c1'));
      await act(() => result.current.handleConfirmDelete());

      expect(mocks.enqueueSnackbar).not.toHaveBeenCalled();
    });
  });
});
