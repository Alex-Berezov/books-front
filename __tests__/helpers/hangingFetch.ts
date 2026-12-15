/**
 * Подмены `fetch` для тестов таймаута `lib/http.ts` (`T217`). Обе падают только
 * по `signal` запроса, как настоящий `fetch`.
 */
import { vi } from 'vitest';

/** Отказ по `signal`: сразу, если он уже отменён, иначе по событию `abort`. */
const rejectOnAbort = (
  signal: AbortSignal | null | undefined,
  reject: (reason: unknown) => void
) => {
  if (signal?.aborted) {
    reject(signal.reason);
    return;
  }
  signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
};

/** `fetch`, который не отдаёт даже заголовков. */
export const hangingFetch = () =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => rejectOnAbort(init?.signal, reject))
    );

/** `fetch`, который отдаёт заголовки 200 сразу, а тело не дочитывается никогда. */
export const hangingBodyFetch = () =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"ok":'));
        rejectOnAbort(init?.signal, (reason) => controller.error(reason));
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  });
