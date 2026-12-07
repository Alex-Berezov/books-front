/**
 * React Query hooks for the translation run of a whole book (F05-7, `admin` only).
 *
 * Запуск идёт фоном на бэкенде: ход перечитывается раз в несколько секунд, пока операция
 * запуска `active` или идёт одна из его операций досье и глоссария (решение арбитра
 * `F05 | F05-7`: на паузе `DOSSIER_PAUSED` работает досье). 503 `LLM_DISABLED`
 * и `LLM_MODELS_UNAVAILABLE` окно показывает своей плашкой (`localErrorCodes`).
 */

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import {
  cancelLlmOperation,
  LLM_MODELS_UNAVAILABLE,
  resumeLlmOperation,
} from '@/api/endpoints/admin/llm';
import {
  cancelTranslationRun,
  getBookTranslationRuns,
  getTranslationRun,
  getTranslationRunEstimate,
  getTranslationRunReport,
  getTranslationSource,
  pauseTranslationRun,
  resumeTranslationRun,
  startTranslationRun,
} from '@/api/endpoints/admin/translation';
import { localErrorCodes } from '@/lib/api/local-error-codes';
import { SUPPORTED_LANGS } from '@/lib/i18n/lang';
import type { ApiError } from '@/types/api';
import type {
  LlmOperation,
  ResumeTranslationRunRequest,
  StartTranslationRunRequest,
  TranslationRun,
  TranslationRunEstimateParams,
  TranslationRunListItem,
  TranslationRunAnalysis,
  TranslationRunWorld,
  TranslationRunSummary,
} from '@/types/api-schema';
import { invalidateBookWorld } from './useBookWorld';
import { chapterKeys } from './useChapters';
import { seoCoreQueryKeys } from './useSeoCore';
import { COMPARE_REFETCH_MS, LLM_DISABLED } from './useTranslationCompare';

/** Языков в запуске — не больше языков сайта (валидатор `StartTranslationRunDto`). */
export const RUN_MAX_LANGUAGES = SUPPORTED_LANGS.length;

const LOCAL_CODES = localErrorCodes([LLM_DISABLED, LLM_MODELS_UNAVAILABLE]);

export const translationRunKeys = {
  all: ['translation-run'] as const,
  source: (versionId: string) => [...translationRunKeys.all, 'source', versionId] as const,
  /** Префикс оценок версии: старт сбрасывает все наборы языков разом. */
  estimates: (versionId: string) => [...translationRunKeys.all, 'estimate', versionId] as const,
  estimate: (versionId: string, params: TranslationRunEstimateParams) =>
    [...translationRunKeys.estimates(versionId), params] as const,
  /** Префикс всех списков книги: сброс задевает и идущие запуски версии, и последний. */
  list: (bookId: string) => [...translationRunKeys.all, 'list', bookId] as const,
  versionRuns: (bookId: string, versionId: string, filter: 'active' | 'latest') =>
    [...translationRunKeys.list(bookId), versionId, filter] as const,
  history: (bookId: string, versionId: string, page: number) =>
    [...translationRunKeys.list(bookId), versionId, 'history', page] as const,
  detail: (id: string) => [...translationRunKeys.all, 'detail', id] as const,
  report: (id: string) => [...translationRunKeys.all, 'report', id] as const,
};

/** Можно ли переводить версию и на какие языки; `enabled` — только у `admin` (403 остальным). */
export const useTranslationSource = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: translationRunKeys.source(versionId),
    queryFn: () => getTranslationSource(versionId),
    enabled,
    retry: false,
  });

/** Набор языков без порядка кликов: `[ru, fr]` и `[fr, ru]` — одна оценка, один ключ. */
const sortedParams = (params: TranslationRunEstimateParams): TranslationRunEstimateParams => ({
  ...params,
  languages: [...params.languages].sort(),
});

/** Оценка до запуска: запрос уходит только с выбранными языками, на каждую смену выбора. */
export const useTranslationRunEstimate = (
  versionId: string,
  params: TranslationRunEstimateParams | null
) => {
  const sorted = params ? sortedParams(params) : null;
  return useQuery({
    queryKey: translationRunKeys.estimate(versionId, sorted ?? { languages: [] }),
    queryFn: () => getTranslationRunEstimate(versionId, sorted as TranslationRunEstimateParams),
    enabled:
      sorted !== null &&
      sorted.languages.length > 0 &&
      sorted.languages.length <= RUN_MAX_LANGUAGES,
    retry: false,
    // Оценка зависит от настроек этапов (модели, `maxTokens`, отказ досье на старте — T147):
    // окно, открытое после их правки, берёт свежую, как `useDossierEstimate`.
    staleTime: 0,
    meta: LOCAL_CODES,
  });
};

/**
 * Запуски версии для её блока (решение арбитра `F05 | F05-7`, /fix В1): все идущие и на паузе —
 * у версии их бывает несколько, по языку на запуск; нет ни одного — её последний. Фильтром на
 * сервере, а не по первой странице книги.
 */
export const useVersionTranslationRuns = (bookId: string, versionId: string) => {
  const active = useQuery({
    queryKey: translationRunKeys.versionRuns(bookId, versionId, 'active'),
    queryFn: () =>
      getBookTranslationRuns(bookId, {
        bookVersionId: versionId,
        active: true,
        // Идущих запусков у версии не больше языков: по запуску на язык (Р23).
        limit: RUN_MAX_LANGUAGES,
      }),
  });
  const latest = useQuery({
    queryKey: translationRunKeys.versionRuns(bookId, versionId, 'latest'),
    queryFn: () => getBookTranslationRuns(bookId, { bookVersionId: versionId, limit: 1 }),
  });
  const running = active.data?.items ?? [];
  // Последний закончившийся остаётся виден и рядом с идущими: его отчёт и черновик (§2.4).
  const finished = (latest.data?.items ?? []).filter((r) => !running.some((a) => a.id === r.id));
  return {
    runs: [...running, ...finished],
    // Отказ «последнего» прячет блок, только когда идущих нет: идущие показываются и без него.
    error: active.error ?? (running.length === 0 ? latest.error : null),
    // Списки ещё не прочитаны: пустой `runs` — не «запусков нет» (экран перевода не пишет
    // «не переводилась» до ответа).
    isLoading: active.isLoading || (running.length === 0 && latest.isLoading),
    refetch: () => Promise.all([active.refetch(), latest.refetch()]),
  };
};

/** Запусков на странице истории (решение арбитра `F05 | F05-8`, В3). */
export const RUN_HISTORY_PAGE_SIZE = 10;

/**
 * История запусков версии-исходника (F05-8): все её запуски, новые первыми, страницами. Без опроса —
 * ход идущих в блоке хода; старт и кнопки запуска сбрасывают её общим префиксом списков книги.
 */
export const useTranslationRunHistory = (bookId: string, versionId: string, page: number) =>
  useQuery({
    queryKey: translationRunKeys.history(bookId, versionId, page),
    queryFn: () =>
      getBookTranslationRuns(bookId, {
        bookVersionId: versionId,
        page,
        limit: RUN_HISTORY_PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
    // Разделы Summary, Analysis и World пишутся после конца запуска, а запуск может уйти из блока
    // хода (там идущие и последний) — история сама держит их строки свежими, пока они не встали
    // (F06-5b, F07-3b, F08-9b).
    refetchInterval: (query) =>
      query.state.status !== 'error' &&
      (query.state.data?.items ?? []).some((r) => areSectionsInFlight(r, r.results))
        ? COMPARE_REFETCH_MS
        : false,
  });

const isWorking = (op: LlmOperation): boolean => op.status === 'active';

/**
 * Раздел Summary какого-то языка ещё идёт сам (F06-5b): автозапуск ждёт задачи или ход пишет
 * не на паузе. Операций раздела в `run.operations` нет, а запуск гаснет с последним языком —
 * без этого строка Summary застыла бы на «waiting to start». Пауза и конец хода — не идёт.
 */
export const isSummaryInFlight = (
  languages: ReadonlyArray<{ summary: TranslationRunSummary | null }>
): boolean => languages.some(({ summary }) => isSectionInFlight(summary));

/** Анализ какого-то языка ещё идёт сам (F07-3b) — то же правило, что у раздела Summary. */
export const isAnalysisInFlight = (
  languages: ReadonlyArray<{ analysis: TranslationRunAnalysis | null }>
): boolean => languages.some(({ analysis }) => isSectionInFlight(analysis));

/**
 * Мир какого-то языка ещё идёт сам (F08-9b). `pending` мира бэкенд держит без срока, пока ждёт
 * анализа своего языка, в том числе на паузе анализа (решение арбитра `F08 | F08-9b-1` (4)), —
 * поэтому `pending` не идёт, пока анализ того же языка не в руках запуска: ход `building`, а его
 * операция стоит (пауза, срыв, отмена) или не из запуска (`null` — перезапущен на вкладке), либо
 * автозапуск анализа пропущен или отброшен (`skipped`, `discarded`: ход ведут на вкладке Analysis)
 * — исход экрана берёт паузу или проблему от строки Analysis (решение арбитра `F08 | F08-9b-2`).
 * Цена: когда ручной ход анализа кончится и мир стартует сам, строка World обновится только
 * при перечитывании страницы — вечный опрос дороже. Анализ идёт, ждёт старта, ещё не появился,
 * готов или упал — идёт: бэкенд сам доведёт мир до старта или до `WORLD_ANALYSIS_MISSING`.
 * Принятый край: анализ запуска готов, а поверх идёт ручной ход анализа версии на вкладке и встал
 * на паузу — бэкенд ждёт его без срока, и опрос идёт, пока ход не сдвинется (фронт ручной ход
 * версии не различает; потолок опроса показал бы ложную остановку). Прочее — то же правило, что
 * у Summary и Analysis.
 */
export const isWorldInFlight = (
  languages: ReadonlyArray<{
    world: TranslationRunWorld | null;
    analysis: TranslationRunAnalysis | null;
  }>
): boolean =>
  languages.some(({ world, analysis }) =>
    world?.status === 'pending'
      ? // `== null`: ответ прежнего бэкенда поля `analysis` может не нести вовсе.
        analysis == null ||
        analysis.status === 'pending' ||
        analysis.status === 'ready' ||
        analysis.status === 'failed' ||
        isSectionInFlight(analysis)
      : isSectionInFlight(world)
  );

const isSectionInFlight = (
  s: Pick<TranslationRunSummary, 'status' | 'operationStatus'> | null
): boolean =>
  s !== null &&
  (s.status === 'pending' ||
    // `done` при `building` — окно между закрытием операции и записью статуса хода.
    (s.status === 'building' && (s.operationStatus === 'active' || s.operationStatus === 'done')));

/** Включённый у запуска раздел какого-то языка ещё идёт сам (Summary, Analysis или World). */
const areSectionsInFlight = (
  run: { writeSummary: boolean; writeAnalysis: boolean; writeWorld: boolean },
  languages: ReadonlyArray<{
    summary: TranslationRunSummary | null;
    analysis: TranslationRunAnalysis | null;
    world: TranslationRunWorld | null;
  }>
): boolean =>
  (run.writeSummary && isSummaryInFlight(languages)) ||
  (run.writeAnalysis && isAnalysisInFlight(languages)) ||
  // `?? null`: ответ прежнего бэкенда поля `world` не несёт вовсе (окно выката, F08-9b).
  (run.writeWorld &&
    isWorldInFlight(languages.map((l) => ({ world: l.world ?? null, analysis: l.analysis }))));

/**
 * Строка списка запусков ещё «живая» — её отчёт перечитывается: идёт операция запуска или раздел
 * Summary, Analysis или World языка (одно правило на ход экрана перевода и историю).
 */
export const isRunRowLive = (
  row: Pick<
    TranslationRunListItem,
    'operation' | 'writeSummary' | 'writeAnalysis' | 'writeWorld' | 'results'
  >
): boolean => row.operation.status === 'active' || areSectionsInFlight(row, row.results);

/** Идёт сам запуск или одна из его операций досье и глоссария. */
const isRunWorking = (run: TranslationRun): boolean =>
  isWorking(run.operation) || run.operations.some(isWorking);

const isRunSectionWorking = (run: TranslationRun): boolean =>
  areSectionsInFlight(run, run.languages);

/**
 * Перечитывать, пока идёт запуск, одна из его операций досье и глоссария или раздел Summary или
 * Analysis языка; всё на паузе или закончилось — без опроса. Запрос упал — опрос встаёт, отказ виден
 * своей плашкой.
 */
export const translationRunRefetchInterval = (
  run: TranslationRun | undefined,
  failed = false
): number | false =>
  !failed && run !== undefined && (isRunWorking(run) || isRunSectionWorking(run))
    ? COMPARE_REFETCH_MS
    : false;

/**
 * Запуск или его досье сменили состояние: языки (`translation-source`), списки запусков книги
 * и отчёт — устарели. Одно место и для кнопок, и для конца опроса. Сам ход здесь не сбрасывается:
 * из чтения хода это перезапустило бы то же чтение по кругу — кнопки сбрасывают его сами.
 * Список глав версии каждого языка — тоже: с D9 перевод пишет и в черновик редактора, который
 * мог лежать в кэше пустым (решение арбитра `F05 | F05-19`).
 */
const invalidateRunDependents = (
  queryClient: QueryClient,
  run: Pick<TranslationRun, 'id' | 'bookVersionId'> & Partial<Pick<TranslationRun, 'languages'>>,
  bookId: string
) => {
  // Перевод записал главы черновиков — их мир книги встаёт на пересчёт (F08-2). Только на смене
  // состояния, не в опросе хода: каждое чтение перечитывало бы вкладку World по кругу.
  for (const l of run.languages ?? []) {
    if (!l.draftVersionId) continue;
    invalidateBookWorld(queryClient, l.draftVersionId);
    // Автозапуск завёл сборку ядра (F09-8): вкладка «SEO» не должна показывать «хода нет» из кэша.
    void queryClient.invalidateQueries({ queryKey: seoCoreQueryKeys.run(l.draftVersionId) });
  }
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: translationRunKeys.report(run.id) }),
    queryClient.invalidateQueries({ queryKey: translationRunKeys.list(bookId) }),
    queryClient.invalidateQueries({ queryKey: translationRunKeys.source(run.bookVersionId) }),
    invalidateDraftChapters(queryClient, run),
  ]);
};

/**
 * Списки глав версий, в которые пишут языки запуска (только языки с `draftVersionId`). С D9 это
 * может быть черновик редактора, открытый на вкладке глав: устаревший список открыл бы главу
 * из кэша, и ручное сохранение затёрло бы перевод (решение арбитра `F05 | F05-19`, LEGACY-441).
 * Сбрасывается и каждым чтением идущего хода: перечитываются только смонтированные запросы.
 */
const invalidateDraftChapters = (
  queryClient: QueryClient,
  run: Partial<Pick<TranslationRun, 'languages'>>
) =>
  Promise.all(
    (run.languages ?? []).flatMap((l) =>
      l.draftVersionId
        ? [queryClient.invalidateQueries({ queryKey: chapterKeys.list(l.draftVersionId) })]
        : []
    )
  );

export const useTranslationRun = (id: string | null, bookId: string) => {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: translationRunKeys.detail(id ?? ''),
    queryFn: async () => {
      const before = queryClient.getQueryData<TranslationRun>(translationRunKeys.detail(id ?? ''));
      const run = await getTranslationRun(id as string);
      // Запуск или раздел Summary/Analysis/World языка встал на этом чтении (конец, отмена, пауза —
      // в том числе из другой вкладки): языки и списки иначе остались бы «в процессе» до
      // перезагрузки. Конец запуска сбрасывает их сразу, не дожидаясь раздела, который ещё пишет
      // (F06-5b). Стоящий ход, прочитанный заново, ничего не сбрасывает — сброс только на переходе.
      if (
        before !== undefined &&
        ((isRunWorking(before) && !isRunWorking(run)) ||
          (isRunSectionWorking(before) && !isRunSectionWorking(run)))
      ) {
        void invalidateRunDependents(queryClient, run, bookId);
      } else if (isRunWorking(run)) {
        // Запуск пишет главы: списки глав его версий - каждым чтением хода.
        void invalidateDraftChapters(queryClient, run);
      }
      return run;
    },
    enabled: id !== null,
    refetchInterval: (query) =>
      translationRunRefetchInterval(query.state.data, query.state.status === 'error'),
  });
};

/**
 * Отчёт идущего запуска меняется на каждом шаге: каждое открытие окна читает его заново, а пока
 * окно открыто у идущего запуска (`live`) — перечитывает с шагом опроса хода.
 */
export const useTranslationRunReport = (id: string | null, live = false) =>
  useQuery({
    queryKey: translationRunKeys.report(id ?? ''),
    queryFn: () => getTranslationRunReport(id as string),
    enabled: id !== null,
    staleTime: 0,
    refetchInterval: live ? COMPARE_REFETCH_MS : false,
  });

/**
 * Пауза, «продолжить» и отмена запуска и «продолжить»/«отменить» его операций досье
 * и глоссария (В5): после ответа ход, отчёт, списки и языки перечитываются — и при отказе,
 * 409 значит, что на экране устаревшее состояние.
 */
export const useTranslationRunActions = (
  run: Pick<TranslationRun, 'id' | 'bookVersionId'>,
  bookId: string
) => {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: translationRunKeys.detail(run.id) }),
      invalidateRunDependents(queryClient, run, bookId),
    ]);

  const pause = useMutation<TranslationRun, ApiError, void>({
    mutationFn: () => pauseTranslationRun(run.id),
    onSettled: refresh,
  });
  const resume = useMutation<TranslationRun, ApiError, ResumeTranslationRunRequest>({
    mutationFn: (data) => resumeTranslationRun(run.id, data),
    meta: LOCAL_CODES,
    onSettled: refresh,
  });
  const cancel = useMutation<TranslationRun, ApiError, void>({
    mutationFn: () => cancelTranslationRun(run.id),
    onSettled: refresh,
  });
  // Операция досье на `LIMIT_REACHED` выходит из паузы только с новым лимитом (карточка, «От F05-4a»).
  const resumeOperation = useMutation<LlmOperation, ApiError, { id: string; limitUsd?: string }>({
    mutationFn: ({ id, limitUsd }) => resumeLlmOperation(id, limitUsd),
    meta: LOCAL_CODES,
    onSettled: refresh,
  });
  const cancelOperation = useMutation<LlmOperation, ApiError, string>({
    mutationFn: cancelLlmOperation,
    onSettled: refresh,
  });
  return { pause, resume, cancel, resumeOperation, cancelOperation };
};

export const useStartTranslationRun = (
  versionId: string,
  bookId: string,
  options?: UseMutationOptions<TranslationRun, ApiError, StartTranslationRunRequest>
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data) => startTranslationRun(versionId, data),
    ...options,
    meta: { ...options?.meta, ...LOCAL_CODES },
    onSuccess: (...args) => {
      const [started] = args;
      queryClient.setQueryData(translationRunKeys.detail(started.id), started);
      // Языки запуска теперь `TRANSLATION_IN_PROGRESS`, досье строится: и то и другое меняется.
      void queryClient.invalidateQueries({ queryKey: translationRunKeys.list(bookId) });
      void queryClient.invalidateQueries({ queryKey: translationRunKeys.source(versionId) });
      void queryClient.invalidateQueries({ queryKey: translationRunKeys.estimates(versionId) });
      options?.onSuccess?.(...args);
    },
  });
};
