'use client';

import type { FC, FormEvent } from 'react';
import { useState } from 'react';
import { Button } from '@/components/admin/common/Button';
import { Input } from '@/components/common/Input';
import type { SeoPlacementRequest } from '@/types/api-schema';
import { hasPhraseText, isPickReady, pickRequest, SEO_LIMITS } from './seoCore.utils';
import styles from './SeoTab.module.scss';
import { SeoReasonInput, SeoTargetPicker } from './SeoTargetPicker';
import { useSeoPick } from './useSeoPick';

/**
 * Manual add: phrase + section, pinned by the server; the phrase stays on a refusal. No section
 * by default: the add pins the phrase, so the editor picks where it goes.
 */
export const SeoAddForm: FC<{
  versionId: string;
  busy: boolean;
  onAdd: (phrase: string, data: SeoPlacementRequest) => Promise<boolean>;
}> = ({ versionId, busy, onAdd }) => {
  const [phrase, setPhrase] = useState('');
  const { pick, chosen, reason, setReason, choose, reset, excluding } = useSeoPick();
  const trimmed = phrase.trim();
  // Сервер отбивает фразу без буквы и цифры (400, `@Matches` в `add-seo-keyword.dto.ts`).
  const phraseOk = hasPhraseText(trimmed);
  const ready = phraseOk && chosen && isPickReady(pick);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    if (await onAdd(trimmed, pickRequest(pick, reason))) {
      setPhrase('');
      reset();
    }
  };

  return (
    <form className={styles.toolbar} onSubmit={(e) => void submit(e)}>
      <Input
        size="sm"
        value={phrase}
        onChange={(e) => setPhrase(e.target.value)}
        placeholder="New keyword phrase"
        ariaLabel="New keyword phrase"
        maxLength={SEO_LIMITS.phrase}
      />
      <SeoTargetPicker
        versionId={versionId}
        pick={pick}
        label="Add to section"
        onChange={choose}
        unset={!chosen}
      />
      {excluding && <SeoReasonInput value={reason} onChange={setReason} />}
      <Button type="submit" variant="secondary" disabled={busy || !ready}>
        Add keyword
      </Button>
      {trimmed !== '' && !phraseOk && (
        <span className={styles.hint}>The phrase needs a letter or a digit.</span>
      )}
    </form>
  );
};
