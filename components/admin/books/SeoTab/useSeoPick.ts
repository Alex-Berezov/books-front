'use client';

import { useCallback, useState } from 'react';
import type { SeoPick } from './SeoTab.types';
import type { SeoTarget } from '@/types/api-schema';
import { SEO_DEFAULT_PICK } from './seoCore.utils';

/**
 * Section choice of a row move, a bulk action and a manual add — one rule for all three
 * (`product.md` §5): no section by default, since a click pins keywords (`editorLocked`) in the
 * first section of the list; the exclusion reason lives only while «Excluded» is picked.
 * `start` — a section already chosen by the editor (the row «Exclude…»).
 */
export const useSeoPick = (start?: SeoTarget) => {
  const [pick, setPick] = useState<SeoPick>(
    start ? { target: start, entityKey: '' } : SEO_DEFAULT_PICK
  );
  const [chosen, setChosen] = useState(start !== undefined);
  const [reason, setReason] = useState('');

  const choose = useCallback((next: SeoPick) => {
    setPick(next);
    setChosen(true);
    // Ушли из «Excluded» — причина забыта, а не всплывёт при следующем исключении.
    if (next.target !== 'excluded') setReason('');
  }, []);

  const reset = useCallback(() => {
    setPick(SEO_DEFAULT_PICK);
    setChosen(false);
    setReason('');
  }, []);

  return {
    pick,
    chosen,
    reason,
    setReason,
    choose,
    reset,
    /** «Excluded» picked: the reason input is shown and the action is named «Exclude». */
    excluding: chosen && pick.target === 'excluded',
  };
};
