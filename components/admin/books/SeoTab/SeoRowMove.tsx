'use client';

import type { FC } from 'react';
import { Button } from '@/components/admin/common/Button';
import type { SeoKeyword, SeoTarget, UpdateSeoKeywordRequest } from '@/types/api-schema';
import { isPickReady, pickRequest } from './seoCore.utils';
import styles from './SeoTab.module.scss';
import { SeoReasonInput, SeoTargetPicker } from './SeoTargetPicker';
import { useSeoPick } from './useSeoPick';

/**
 * Move of one row (`product.md` §5): any section, a hero page with its entity, an exclusion with
 * a reason; from «Excluded» it is the restore. «Move…» and «Restore…» open without a section,
 * «Exclude…» is the choice itself. Stays open on a refusal.
 */
export const SeoRowMove: FC<{
  versionId: string;
  keyword: SeoKeyword;
  own: SeoTarget;
  /** Section the action opened with: `excluded` for «Exclude…», else the row's own. */
  start: SeoTarget;
  busy: boolean;
  onMove: (id: string, data: UpdateSeoKeywordRequest) => Promise<boolean>;
  onClose: () => void;
}> = ({ versionId, keyword, own, start, busy, onMove, onClose }) => {
  const { pick, chosen, reason, setReason, choose, excluding } = useSeoPick(
    start === 'excluded' && own !== 'excluded' ? 'excluded' : undefined
  );
  // Строка страницы героя может перейти к другому герою: свой раздел не прячется, но та же
  // сущность переносом не считается.
  const current = own === 'world_entity' ? keyword.entity?.key : undefined;
  const apply = async () => {
    if (await onMove(keyword.id, pickRequest(pick, reason))) onClose();
  };
  return (
    <div className={styles.toolbar}>
      <SeoTargetPicker
        versionId={versionId}
        pick={pick}
        label={`Move ${keyword.phrase} to`}
        onChange={choose}
        exclude={own === 'world_entity' ? undefined : own}
        unset={!chosen}
      />
      {excluding && <SeoReasonInput value={reason} onChange={setReason} />}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={busy || !chosen || !isPickReady(pick, current)}
        onClick={() => void apply()}
      >
        {excluding ? 'Exclude' : own === 'excluded' ? 'Restore' : 'Move'}
      </Button>
      <Button type="button" variant="link" size="sm" onClick={onClose}>
        Cancel
      </Button>
    </div>
  );
};
