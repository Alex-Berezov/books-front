import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StartRunModal } from '@/components/admin/translation-run/StartRunModal';
import { ApiError } from '@/types/api';
import type {
  LlmStageSetting,
  TranslationRunEstimate,
  TranslationRunEstimateParams,
  TranslationSource,
} from '@/types/api-schema';
import { buttonByText, checkboxByLabel, queryCheckboxByLabel } from '../../helpers/cheapQueries';

/**
 * F05-7: окно запуска перевода. Хуки подменены: проверяется, какие языки можно выбрать (§2.2,
 * §7 п.10), что оценка перезапрашивается на смену выбора и что уходит в старт.
 */

interface EstimateState {
  data: TranslationRunEstimate | undefined;
  isSuccess: boolean;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
}

const hooks = vi.hoisted(() => ({
  estimateParams: [] as Array<TranslationRunEstimateParams | null>,
  estimate: {} as EstimateState,
  start: { isError: false, error: null as unknown },
  settingsError: false,
  mutate: vi.fn(),
}));

const stage = (name: string, model: string): LlmStageSetting => ({
  stage: name,
  model,
  fallbacks: [],
  temperature: null,
  maxTokens: 1000,
  enabled: true,
  maxPricePerMTok: null,
  source: 'default',
  updatedAt: null,
});

vi.mock('@/api/hooks', () => ({
  RUN_MAX_LANGUAGES: 5,
  useLlmModels: () => ({ data: { items: [] } }),
  useLlmStageSettings: () =>
    hooks.settingsError
      ? { data: undefined, isError: true, error: new Error('x') }
      : {
          data: {
            items: [
              stage('translate', 'base/translate'),
              stage('check_semantic', 'other/check'),
              stage('dossier', 'dossier/model'),
            ],
          },
          isError: false,
        },
  useTranslationRunEstimate: (_: string, params: TranslationRunEstimateParams | null) => {
    hooks.estimateParams.push(params);
    return hooks.estimate;
  },
  useStartTranslationRun: () => ({ mutate: hooks.mutate, isPending: false, ...hooks.start }),
}));

const source: TranslationSource = {
  canTranslate: true,
  reason: null,
  sourceVersionId: 'v1',
  sourceLanguage: 'en',
  originalLanguageRaw: 'English',
  originalLanguageMismatch: false,
  targets: [
    { language: 'en', available: false, reason: 'IS_SOURCE' },
    { language: 'es', available: true, reason: null },
    { language: 'fr', available: false, reason: 'VERSION_HAS_TEXT' },
    { language: 'pt', available: false, reason: 'NOT_IN_INTAKE' },
    { language: 'ru', available: false, reason: 'TRANSLATION_IN_PROGRESS' },
  ],
};

const renderModal = (over: Partial<TranslationSource> = {}) =>
  render(
    <StartRunModal
      isOpen
      onCancel={vi.fn()}
      onStarted={vi.fn()}
      versionId="v1"
      bookId="b1"
      source={{ ...source, ...over }}
    />
  );

const estimateData: TranslationRunEstimate = {
  translateModel: 'base/translate',
  chapters: 2,
  chunks: 3,
  dossier: {
    estimateUsd: '0.5',
    suggestedLimitUsd: '0.75',
    upperBound: true,
    refusedTooLong: false,
  },
  languages: [
    {
      language: 'es',
      glossary: { estimateUsd: '0.2', suggestedLimitUsd: '0.3', upperBound: true },
      splitUsd: '0',
      translateUsd: '1',
      checkUsd: '0.2',
      finalCheckUsd: '0.1',
      metadataUsd: '0.01',
      summaryUsd: null,
      analysisUsd: null,
      worldUsd: null,
      seoCoreUsd: null,
      totalUsd: '1.31',
    },
  ],
  upperBound: true,
  translationsUsd: '1.31',
  summaryUsd: null,
  analysisUsd: null,
  worldUsd: null,
  seoCoreUsd: null,
  totalUsd: '1.81',
  minLimitUsd: '0.75',
  defaultLimitUsd: '20',
  nearLimitChapters: [],
};

describe('Окно запуска перевода (F05-7)', () => {
  beforeEach(() => {
    hooks.estimateParams.length = 0;
    hooks.mutate.mockClear();
    hooks.estimate = {
      data: undefined,
      isSuccess: false,
      isError: false,
      isFetching: false,
      error: null,
    };
    hooks.start = { isError: false, error: null };
    hooks.settingsError = false;
  });

  const ready = (over: Partial<EstimateState> = {}) => {
    hooks.estimate = {
      data: estimateData,
      isSuccess: true,
      isError: false,
      isFetching: false,
      error: null,
      ...over,
    };
  };

  it('язык исходника не предлагается; языки с версией, вне анкеты и с идущим переводом недоступны, каждый со своей подписью', () => {
    renderModal();

    expect(queryCheckboxByLabel('EN')).not.toBeInTheDocument();
    expect(checkboxByLabel('ES')).toBeEnabled();
    expect(checkboxByLabel('FR')).toBeDisabled();
    expect(checkboxByLabel('PT')).toBeDisabled();
    expect(checkboxByLabel('RU')).toBeDisabled();
    expect(
      screen.getByText('the version in this language already has chapter content')
    ).toBeInTheDocument();
    expect(screen.getByText('not in the rights intake of the book')).toBeInTheDocument();
    expect(screen.getByText('a translation into it is in progress')).toBeInTheDocument();
  });

  it('оценка перезапрашивается на смену выбора языков', () => {
    renderModal({
      targets: [
        { language: 'es', available: true, reason: null },
        { language: 'fr', available: true, reason: null },
      ],
    });

    fireEvent.click(checkboxByLabel('ES'));
    fireEvent.click(checkboxByLabel('FR'));

    expect(hooks.estimateParams[0]).toBeNull();
    expect(hooks.estimateParams).toContainEqual({
      languages: ['es'],
      writeSummary: true,
      writeAnalysis: true,
    });
    expect(hooks.estimateParams.at(-1)).toEqual({
      languages: ['es', 'fr'],
      writeSummary: true,
      writeAnalysis: true,
    });
  });

  it('модели этапов видны из настроек; оценка — досье, язык и итог строками, подпись про повторы', () => {
    ready();
    renderModal();

    expect(screen.getByText('Meaning check: other/check')).toBeInTheDocument();
    expect(screen.getByText('Dossier: dossier/model')).toBeInTheDocument();
    expect(screen.getByText('Dossier (own limit $0.75)')).toBeInTheDocument();
    expect(screen.getByText('Glossary ES (own limit $0.3)')).toBeInTheDocument();
    expect(screen.getByText('Translation ES')).toBeInTheDocument();
    expect(screen.getByText('$1.31')).toBeInTheDocument();
    expect(screen.getByText('$1.81')).toBeInTheDocument();
    // Jev входит в оценку проверок с F05-R (решение арбитра `F05 | F05-R`, Р9).
    expect(
      screen.getByText('The estimate does not include retries of pieces after a failed check.')
    ).toBeInTheDocument();
  });

  it('досье, которому старт откажет DOSSIER_TOO_LONG, помечено «не построится»; без признака подписи нет (T147)', () => {
    ready();
    const { unmount } = renderModal();
    expect(screen.queryByText(/The dossier will not be built/)).not.toBeInTheDocument();
    unmount();

    ready({
      data: { ...estimateData, dossier: { ...estimateData.dossier!, refusedTooLong: true } },
    });
    renderModal();
    expect(screen.getByText(/The dossier will not be built/)).toHaveTextContent(
      'change the settings, then press Resume'
    );
    // Сумма остаётся оценкой, старт не блокируется (решение арбитра T147 (а)).
    expect(screen.getByText('Dossier (own limit $0.75)')).toBeInTheDocument();
    fireEvent.click(checkboxByLabel('ES'));
    expect(buttonByText('Start')).toBeEnabled();
  });

  it('досье свежее или строится (`dossier: null`) — окно рисуется без подписи отказа (T147)', () => {
    ready({ data: { ...estimateData, dossier: null } });
    renderModal();
    expect(screen.getByText('Translation ES')).toBeInTheDocument();
    expect(screen.queryByText(/The dossier will not be built/)).not.toBeInTheDocument();
  });

  it('Start без лимита — умолчание сервера: лимит в тело не уходит, лимит по умолчанию виден', () => {
    ready();
    renderModal();

    expect(screen.getByLabelText('Run limit, $')).toHaveAttribute('placeholder', '$20');
    fireEvent.click(checkboxByLabel('ES'));
    fireEvent.click(buttonByText('Start'));

    expect(hooks.mutate).toHaveBeenCalledWith({
      languages: ['es'],
      writeSummary: true,
      writeAnalysis: true,
    });
  });

  it('отмеченный язык стал недоступен (перечитаны языки) — его можно снять', () => {
    const { rerender } = render(
      <StartRunModal
        isOpen
        onCancel={vi.fn()}
        onStarted={vi.fn()}
        versionId="v1"
        bookId="b1"
        source={source}
      />
    );
    fireEvent.click(checkboxByLabel('ES'));
    rerender(
      <StartRunModal
        isOpen
        onCancel={vi.fn()}
        onStarted={vi.fn()}
        versionId="v1"
        bookId="b1"
        source={{
          ...source,
          targets: [{ language: 'es', available: false, reason: 'TRANSLATION_IN_PROGRESS' }],
        }}
      />
    );

    expect(checkboxByLabel('ES')).toBeEnabled();
    fireEvent.click(checkboxByLabel('ES'));
    expect(checkboxByLabel('ES')).toBeDisabled();
  });

  it('без выбранных языков запустить нельзя', () => {
    ready();
    renderModal();

    expect(buttonByText('Start')).toBeDisabled();
  });

  it('лимит и модель перевода уходят в старт; неверный лимит запуск блокирует', () => {
    ready();
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));

    fireEvent.change(screen.getByLabelText('Run limit, $'), { target: { value: '1,5' } });
    expect(buttonByText('Start')).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Run limit, $'), { target: { value: '7.5' } });
    fireEvent.click(buttonByText('Start'));

    expect(hooks.mutate).toHaveBeenCalledWith({
      languages: ['es'],
      limitUsd: '7.5',
      writeSummary: true,
      writeAnalysis: true,
    });
  });

  it('оценка перечитывается в фоне — Start ждёт новую', () => {
    ready({ isFetching: true });
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));

    expect(buttonByText('Start')).toBeDisabled();
  });

  it('D9: опубликованная версия — своя подпись; код вне словаря (выкат порознь) — как есть', () => {
    renderModal({
      targets: [
        { language: 'en', available: false, reason: 'IS_SOURCE' },
        { language: 'es', available: false, reason: 'VERSION_PUBLISHED' },
        {
          language: 'fr',
          available: false,
          reason: 'SOMETHING_NEW' as TranslationSource['targets'][number]['reason'],
        },
      ],
    });

    expect(checkboxByLabel('ES')).toBeDisabled();
    expect(screen.getByText('the version in this language is published')).toBeInTheDocument();
    expect(screen.getByText('SOMETHING_NEW')).toBeInTheDocument();
    // D9: раздел пишется в версию языка - новую или черновик редактора.
    expect(
      screen.getByText(/its summary starts on the Summary tab of its version/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/its analysis starts on the Analysis tab of its version/)
    ).toBeInTheDocument();
    // F09-8: ядро собирается первым; без разделов его нет — и строки нет.
    const coreFirst = /the sections wait for it up to 30 minutes/;
    expect(screen.getByText(coreFirst)).toBeInTheDocument();
    fireEvent.click(checkboxByLabel('Write Summary'));
    fireEvent.click(checkboxByLabel('Write Analysis'));
    expect(screen.queryByText(coreFirst)).toBeNull();
  });

  it('отказ старта по языку и отказ оценки — своими подписями', () => {
    const conflict = new ApiError({
      message: 'Conflict',
      statusCode: 409,
      error: 'Conflict',
      data: {
        code: 'TRANSLATION_TARGET_UNAVAILABLE',
        languages: [{ language: 'es', reason: 'VERSION_PUBLISHED' }],
      },
    });
    hooks.start = { isError: true, error: conflict };
    hooks.estimate = {
      data: undefined,
      isSuccess: false,
      isError: true,
      isFetching: false,
      error: new ApiError({
        message: 'Conflict',
        statusCode: 409,
        error: 'Conflict',
        data: { code: 'SOURCE_TOO_MANY_CHAPTERS' },
      }),
    };
    renderModal();

    expect(screen.getByText(/ES: the version in this language is published/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'The source has more than 2000 chapters: a translation run takes at most 2000.'
      )
    ).toBeInTheDocument();
  });

  it('настройки этапов не загрузились — плашка, а не вечная загрузка', () => {
    hooks.settingsError = true;
    renderModal();

    expect(screen.getAllByRole('alert').length).toBe(1);
  });

  it('Write Summary включён по умолчанию; снятая галочка не шлёт поле ни в оценку, ни в старт', () => {
    ready();
    renderModal();

    const toggle = checkboxByLabel('Write Summary');
    expect(toggle).toBeChecked();
    fireEvent.click(checkboxByLabel('ES'));
    fireEvent.click(toggle);
    fireEvent.click(buttonByText('Start'));

    expect(hooks.estimateParams.at(-1)).toEqual({ languages: ['es'], writeAnalysis: true });
    expect(hooks.mutate).toHaveBeenCalledWith({ languages: ['es'], writeAnalysis: true });
  });

  it('Write Analysis включён по умолчанию и не зависит от Write Summary: каждая галочка — своё поле (F07-3b)', () => {
    ready();
    renderModal();

    const analysis = checkboxByLabel('Write Analysis');
    expect(analysis).toBeChecked();
    fireEvent.click(checkboxByLabel('ES'));
    fireEvent.click(analysis);
    fireEvent.click(buttonByText('Start'));

    // Снят только анализ — пересказ остаётся; обратный случай — тест Write Summary выше.
    expect(hooks.estimateParams.at(-1)).toEqual({ languages: ['es'], writeSummary: true });
    expect(hooks.mutate).toHaveBeenCalledTimes(1);
    expect(hooks.mutate).toHaveBeenCalledWith({ languages: ['es'], writeSummary: true });
  });

  it('Write World выключен по умолчанию; включение шлёт writeWorld, снятие Analysis снимает и World (F08-9b)', () => {
    ready();
    renderModal();

    const worldBox = checkboxByLabel('Write World');
    expect(worldBox).not.toBeChecked();
    expect(worldBox).toBeEnabled();
    fireEvent.click(checkboxByLabel('ES'));
    expect(hooks.estimateParams.at(-1)).toEqual({
      languages: ['es'],
      writeSummary: true,
      writeAnalysis: true,
    });

    fireEvent.click(worldBox);
    expect(hooks.estimateParams.at(-1)).toEqual({
      languages: ['es'],
      writeSummary: true,
      writeAnalysis: true,
      writeWorld: true,
    });

    // Analysis снят - World неактивен и из запроса уходит.
    const analysis = checkboxByLabel('Write Analysis');
    fireEvent.click(analysis);
    expect(checkboxByLabel('Write World')).toBeDisabled();
    expect(checkboxByLabel('Write World')).not.toBeChecked();
    expect(hooks.estimateParams.at(-1)).toEqual({ languages: ['es'], writeSummary: true });

    // Analysis вернули - World остаётся выключенным: включать его заново.
    fireEvent.click(analysis);
    expect(checkboxByLabel('Write World')).not.toBeChecked();
    fireEvent.click(checkboxByLabel('Write World'));
    fireEvent.click(buttonByText('Start'));
    expect(hooks.mutate).toHaveBeenCalledTimes(1);
    expect(hooks.mutate).toHaveBeenCalledWith({
      languages: ['es'],
      writeSummary: true,
      writeAnalysis: true,
      writeWorld: true,
    });
  });

  it('оценка с World: строка языка и «including Summary, Analysis and World» (F08-9b)', () => {
    ready({
      data: {
        ...estimateData,
        languages: [
          {
            ...estimateData.languages[0],
            summaryUsd: '0.5',
            analysisUsd: '0.7',
            worldUsd: '1.1',
            totalUsd: '3.11',
          },
        ],
        summaryUsd: '0.5',
        analysisUsd: '0.7',
        worldUsd: '1.1',
        totalUsd: '3.61',
      },
    });
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));

    expect(screen.getByText('World ES (own limit)')).toBeInTheDocument();
    expect(
      screen.getByText(/including Summary \$0\.5.*, Analysis \$0\.7 and World \$1\.1/)
    ).toBeInTheDocument();
  });

  it('оценка с SEO core (F09-8): строка языка и доля в итоге; прежний бэкенд без поля - строки нет', () => {
    const language = { ...estimateData.languages[0], summaryUsd: '0.5', seoCoreUsd: '0.04' };
    const data = { ...estimateData, languages: [language], summaryUsd: '0.5', seoCoreUsd: '0.04' };
    ready({ data });
    const { unmount } = renderModal();
    fireEvent.click(checkboxByLabel('ES'));
    expect(
      screen.getByText('SEO core ES (DataForSEO included; own LLM limit)')
    ).toBeInTheDocument();
    expect(screen.getByText(/including Summary \$0\.5.* and SEO core \$0\.04/)).toBeInTheDocument();
    unmount();

    const { seoCoreUsd: _language, ...oldLanguage } = language;
    const { seoCoreUsd: _total, ...old } = data;
    ready({ data: { ...old, languages: [oldLanguage] } as unknown as TranslationRunEstimate });
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));
    expect(screen.getByText(/including Summary/)).toBeInTheDocument();
    expect(screen.queryByText(/^SEO core|including.*SEO core/)).toBeNull();
  });

  it('оценка только с Analysis: итог «including Analysis $X» без «and» (F07-3b)', () => {
    ready({
      data: {
        ...estimateData,
        languages: [{ ...estimateData.languages[0], analysisUsd: '0.7', totalUsd: '2.01' }],
        analysisUsd: '0.7',
        totalUsd: '2.51',
      },
    });
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));

    expect(
      screen.getByText('Total (upper bound), including Analysis $0.7').nextSibling
    ).toHaveTextContent('$2.51');
    expect(screen.queryByText(/^Summary ES/)).not.toBeInTheDocument();
  });

  it('оценка с Analysis и Summary: строка Analysis по языку, итог с обеими суммами, перевод языка без них (F07-3b)', () => {
    ready({
      data: {
        ...estimateData,
        languages: [
          { ...estimateData.languages[0], summaryUsd: '0.5', analysisUsd: '0.7', totalUsd: '2.51' },
        ],
        summaryUsd: '0.5',
        analysisUsd: '0.7',
        totalUsd: '3.01',
      },
    });
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));

    expect(screen.getByText('Analysis ES (own limit)').nextSibling).toHaveTextContent('$0.7');
    expect(screen.getByText('Translation ES').nextSibling).toHaveTextContent('$1.31');
    expect(
      screen.getByText('Total (upper bound), including Summary $0.5 and Analysis $0.7').nextSibling
    ).toHaveTextContent('$3.01');
  });

  it('оценка с Summary: строка по языку и итог с разбивкой, перевод языка без Summary', () => {
    ready({
      data: {
        ...estimateData,
        languages: [{ ...estimateData.languages[0], summaryUsd: '0.5', totalUsd: '1.81' }],
        summaryUsd: '0.5',
        totalUsd: '2.31',
      },
    });
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));

    expect(screen.getByText('Summary ES (own limit)').nextSibling).toHaveTextContent('$0.5');
    expect(screen.getByText('Translation ES').nextSibling).toHaveTextContent('$1.31');
    expect(
      screen.getByText('Total (upper bound), including Summary $0.5').nextSibling
    ).toHaveTextContent('$2.31');
  });

  it('Write Summary включён, а у оценки summaryUsd нет — строк Summary нет, итог без разбивки', () => {
    ready();
    renderModal();
    fireEvent.click(checkboxByLabel('ES'));

    expect(screen.queryByText(/^Summary ES/)).not.toBeInTheDocument();
    expect(screen.getByText('Total (upper bound)').nextSibling).toHaveTextContent('$1.81');
  });
});
