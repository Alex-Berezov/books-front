'use client';

import type { FC } from 'react';
import { useEffect } from 'react';
import { Button } from '@/components/admin/common/Button';
import type { UpdateSeoKeywordRequest } from '@/types/api-schema';
import { isPickReady, pickRequest, SEO_LIMITS } from './seoCore.utils';
import styles from './SeoTab.module.scss';
import { SeoReasonInput, SeoTargetPicker } from './SeoTargetPicker';
import { useSeoPick } from './useSeoPick';

/** Bulk move / exclude of the selected rows: «Excluded» takes an optional reason. */
export const SeoBulkBar: FC<{
  versionId: string;
  count: number;
  /** More than the server takes at once (`SEO_LIMITS.bulkIds`): the action is blocked. */
  tooMany: boolean;
  busy: boolean;
  onApply: (data: UpdateSeoKeywordRequest) => Promise<boolean>;
}> = ({ versionId, count, tooMany, busy, onApply }) => {
  // Раздела по умолчанию нет (`useSeoPick`): один клик закрепил бы все выделенные строки.
  const { pick, chosen, reason, setReason, choose, reset, excluding } = useSeoPick();
  // Панель остаётся смонтированной и без выделения: выделение кончилось любым путём (галочки,
  // фильтр, одиночный перенос, удача группового действия) — раздел и причина сбрасываются,
  // иначе следующее выделение уйдёт с прошлой причиной.
  useEffect(() => {
    if (count === 0) reset();
  }, [count, reset]);
  if (count === 0) return null;

  const apply = async () => {
    if (await onApply(pickRequest(pick, reason))) reset();
  };

  return (
    <div className={styles.toolbar} data-testid="seo-bulk-bar">
      <span>Selected: {count}</span>
      <SeoTargetPicker
        versionId={versionId}
        pick={pick}
        label="Move selected to"
        onChange={choose}
        unset={!chosen}
      />
      {excluding && <SeoReasonInput value={reason} onChange={setReason} />}
      <Button
        type="button"
        variant="secondary"
        disabled={busy || tooMany || !chosen || !isPickReady(pick)}
        onClick={() => void apply()}
      >
        {excluding ? 'Exclude selected' : 'Move selected'}
      </Button>
      {tooMany && (
        <span className={styles.error} role="alert">
          At most {SEO_LIMITS.bulkIds} keywords at once: narrow the selection.
        </span>
      )}
    </div>
  );
};
