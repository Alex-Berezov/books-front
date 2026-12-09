import { onlineManager } from '@tanstack/react-query';
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ListenContentTab } from '@/components/admin/books/ListenContentTab';
import { useListenContentTab } from '@/components/admin/books/ListenContentTab/useListenContentTab';
import { ApiError } from '@/types/api';

const mocks = vi.hoisted(() => ({
  cached: [] as unknown[],
  refetch: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  fetching: false,
  enqueueSnackbar: vi.fn(),
}));

vi.mock('notistack', () => ({ useSnackbar: () => ({ enqueueSnackbar: mocks.enqueueSnackbar }) }));
vi.mock('@/components/admin/books/ListenContentTab/AudioPicker', () => ({
  AudioPicker: () => null,
}));
vi.mock('@/api/hooks', () => {
  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });
  return {
    useAllAudioChapters: () => ({
      data: mocks.cached,
      error: null,
      isLoading: false,
      isFetching: mocks.fetching,
      refetch: mocks.refetch,
    }),
    useCreateAudioChapter: () => ({ mutateAsync: mocks.create, isPending: false }),
    useUpdateAudioChapter: () => ({ mutateAsync: mocks.update, isPending: false }),
    useDeleteAudioChapter: mutation,
  };
});

const audioChapter = (transcript: string, updatedAt: string) => ({
  id: 'a1',
  bookVersionId: 'v1',
  number: 1,
  title: 'T',
  audioUrl: 'https://example.com/a.mp3',
  mediaId: null,
  duration: 10,
  description: null,
  transcript,
  createdAt: '2026-12-09T08:00:00.000Z',
  updatedAt,
});
const old = audioChapter('old transcript', '2026-12-09T09:00:00.000Z');
const fresh = audioChapter('transcript written by someone else', '2026-12-09T10:00:00.000Z');

const answer = (items: unknown[], status = 'success', dataUpdatedAt = Date.now()) => ({
  status,
  dataUpdatedAt,
  data: items,
});
const renderTab = () =>
  renderHook(({ versionId }) => useListenContentTab({ versionId }), {
    initialProps: { versionId: 'v1' },
  });
const warning = (text: RegExp) => [expect.stringMatching(text), { variant: 'warning' }];
const formOf = (transcript: string) => ({
  number: 1,
  title: 'T',
  audioUrl: 'https://example.com/a.mp3',
  mediaId: null,
  duration: 10,
  description: null,
  transcript,
});

/** LEGACY-515: a save of an opened audio chapter must not silently overwrite someone else's text. */
describe('editing an audio chapter', () => {
  beforeEach(() => {
    mocks.cached = [old];
    mocks.fetching = false;
    mocks.refetch.mockReset().mockImplementation(async () => answer([fresh]));
    mocks.update.mockReset();
    mocks.create.mockReset().mockResolvedValue({ id: 'a2' });
    mocks.enqueueSnackbar.mockReset();
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it('opens the freshly read chapter, not the cached copy', async () => {
    const { result } = renderTab();
    await act(() => result.current.handleEditAudioChapter('a1'));

    expect(result.current.isModalOpen).toBe(true);
    expect(result.current.editingChapter?.transcript).toBe(fresh.transcript);
  });

  it.each([
    ['a failed reload', () => answer([old], 'error'), 1],
    ['a cancelled reload that returns the old cache', () => answer([old], 'success', 1), 2],
  ])('does not open over %s', async (_name, reply, calls) => {
    mocks.refetch.mockImplementation(async () => reply());
    const { result } = renderTab();
    await act(() => result.current.handleEditAudioChapter('a1'));

    expect(mocks.refetch).toHaveBeenCalledTimes(calls);
    expect(result.current.isModalOpen).toBe(false);
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([warning(/could not be reloaded/)]);
  });

  it('says that a chapter deleted meanwhile is gone', async () => {
    mocks.refetch.mockImplementation(async () => answer([]));
    const { result } = renderTab();
    await act(() => result.current.handleEditAudioChapter('a1'));

    expect(result.current.isModalOpen).toBe(false);
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([warning(/no longer exists/)]);
  });

  it('warns offline instead of waiting for the network', async () => {
    onlineManager.setOnline(false);
    const { result } = renderTab();
    await act(() => result.current.handleEditAudioChapter('a1'));

    expect(mocks.refetch).not.toHaveBeenCalled();
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([warning(/could not be reloaded/)]);
  });

  it('opens the dialog from the Edit button of the list', async () => {
    render(<ListenContentTab versionId="v1" />);
    await userEvent.click(screen.getByRole('button', { name: /Edit/ }));

    expect(await screen.findByDisplayValue(fresh.transcript)).toBeInTheDocument();
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });

  it('shows Edit as loading, keeps it focusable and does not read again during a reload', async () => {
    mocks.fetching = true;
    render(<ListenContentTab versionId="v1" />);
    const edit = screen.getByRole('button', { name: /Edit/ });
    expect(edit).toHaveClass('ant-btn-loading');
    expect(edit).toBeEnabled();
    await userEvent.click(edit);

    const { result } = renderTab();
    await act(() => result.current.handleEditAudioChapter('a1'));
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
        edit = result.current.handleEditAudioChapter('a1');
      });
      act(() => {
        if (move === 'add') result.current.handleAddAudioChapter();
        if (move === 'delete') result.current.handleDeleteAudioChapter('a1');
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
    await act(() => result.current.handleEditAudioChapter('a1'));
    const save = () => result.current.handleSaveAudioChapter(formOf('mine'));

    await act(save);
    mocks.cached = [audioChapter('newer', '2026-12-09T11:00:00.000Z')];
    rerender({ versionId: 'v1' });
    await act(save);

    expect(result.current.isModalOpen).toBe(true);
    expect(result.current.editingChapter).toEqual(fresh);
    expect(mocks.update.mock.calls.map(([v]) => v.data.expectedUpdatedAt)).toEqual([
      fresh.updatedAt,
      fresh.updatedAt,
    ]);
    const changed = [
      expect.stringMatching(/has changed since you opened it/),
      { variant: 'error', autoHideDuration: 20_000 },
    ];
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([changed, changed]);
  });

  it('another 409 keeps the common message, not the one about a changed chapter', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.update.mockRejectedValue(
      new ApiError({ statusCode: 409, message: 'Audio chapter with number 1 already exists' })
    );
    const { result } = renderTab();
    await act(() => result.current.handleEditAudioChapter('a1'));
    await act(() => result.current.handleSaveAudioChapter(formOf('mine')));

    expect(result.current.isModalOpen).toBe(true);
    expect(mocks.enqueueSnackbar.mock.calls).toEqual([
      [expect.not.stringMatching(/has changed since you opened it/), { variant: 'error' }],
    ]);
  });

  it('a new chapter is created without expectedUpdatedAt', async () => {
    const { result } = renderTab();
    act(() => result.current.handleAddAudioChapter());
    await act(() => result.current.handleSaveAudioChapter(formOf('new')));

    expect(mocks.create.mock.calls).toHaveLength(1);
    expect(mocks.create.mock.calls[0][0].data).not.toHaveProperty('expectedUpdatedAt');
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
