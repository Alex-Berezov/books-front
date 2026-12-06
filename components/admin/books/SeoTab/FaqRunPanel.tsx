'use client';

import { type FC, useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateBookFaq,
  useFaqWrite,
  useFaqWriteActions,
  useFaqWriteEstimate,
} from '@/api/hooks';
import { StepRunPanel } from '@/components/admin/books/ContentDraft';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { FaqWrite } from '@/types/api-schema';
import {
  faqDiscardText,
  faqDropText,
  faqEstimateText,
  faqRefusalText,
  faqResultText,
  faqStepText,
} from './faq.utils';
import styles from './SeoTab.module.scss';

interface FaqRunPanelProps {
  versionId: string;
  lang: SupportedLang;
}

/** «Write FAQ» on the shared step-run frame; dropped items of a finished run under the steps. */
export const FaqRunPanel: FC<FaqRunPanelProps> = ({ versionId, lang }) => {
  const queryClient = useQueryClient();
  const faq = useFaqWrite(versionId, true);
  const run = faq.data ? faq.data.draft : undefined;
  const actions = useFaqWriteActions(versionId);
  // Ход закончился на глазах у редактора — пары записаны (или сняты): перечитать список и ядро.
  const onRunChange = useCallback(
    (changed: FaqWrite) => {
      if (changed.status !== 'building') void invalidateBookFaq(queryClient, versionId);
    },
    [queryClient, versionId]
  );

  // Шаг save записал пары, а ход ещё `building` (пауза до `finishRun`): рамка хода этого не видит
  // (её отметка — статусы), а старых черновиков в базе уже нет — перечитать список и ядро сразу.
  const written = run?.status === 'building' ? run.written : null;
  const seenWritten = useRef(written);
  useEffect(() => {
    const before = seenWritten.current;
    seenWritten.current = written;
    if (before === null && written !== null) void invalidateBookFaq(queryClient, versionId);
  }, [written, queryClient, versionId]);

  return (
    <StepRunPanel
      versionId={versionId}
      lang={lang}
      run={run}
      loadError={faq.isError ? faq.error : null}
      onRetry={() => void faq.refetch()}
      actions={actions}
      useEstimate={useFaqWriteEstimate}
      label="Write FAQ"
      testId="seo-faq-run"
      startVariant="secondary"
      discardLabel="Discard FAQ run"
      loadErrorText="Could not load the FAQ run"
      estimateText={faqEstimateText}
      resultText={faqResultText}
      stepText={faqStepText}
      discardText={faqDiscardText}
      refusalText={faqRefusalText}
      onRunChange={onRunChange}
    >
      {run && run.status !== 'building' && run.dropped.length > 0 && (
        <div className={styles.field} data-testid="seo-faq-dropped">
          <span className={styles.label}>Not written</span>
          <ul>
            {run.dropped.map((drop, i) => (
              <li key={i} className={styles.hint}>
                {faqDropText(drop)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </StepRunPanel>
  );
};
