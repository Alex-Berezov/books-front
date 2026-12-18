'use client';

import type { FC } from 'react';
import { useEffect } from 'react';
import { useBookWorld } from '@/api/hooks';
import { Button } from '@/components/admin/common/Button';
import { NativeSelect } from '@/components/admin/common/NativeFields';
import { Input } from '@/components/common/Input';
import type { SeoPick } from './SeoTab.types';
import type { SeoTarget } from '@/types/api-schema';
import { SEO_LIMITS, SEO_TARGETS, SEO_TARGET_LABELS } from './seoCore.utils';
import styles from './SeoTab.module.scss';

/** Reason of an exclusion, within the server limit. */
export const SeoReasonInput: FC<{ value: string; onChange: (value: string) => void }> = ({
  value,
  onChange,
}) => (
  <Input
    size="sm"
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder="Reason (default: editor)"
    ariaLabel="Exclude reason"
    maxLength={SEO_LIMITS.excludeReason}
  />
);

/** Entities of the version world; a failed load is named, not shown as an empty world. */
const EntitySelect: FC<{
  versionId: string;
  value: string;
  onChange: (key: string) => void;
}> = ({ versionId, value, onChange }) => {
  const world = useBookWorld(versionId);
  const loaded = world.data?.entities;
  // Сущность удалили, список перечитан: выбранный ключ больше не на экране — снять его, иначе
  // кнопка осталась бы активной для выбора, которого не видно (сервер ответил бы 404).
  // Перечитывание мира упало: список не на экране, выбранный ключ не проверить — тоже снять.
  const failed = Boolean(world.error);
  useEffect(() => {
    if (value === '') return;
    if (failed || (loaded && !loaded.some((e) => e.key === value))) onChange('');
  }, [failed, loaded, value, onChange]);
  if (world.error) {
    return (
      <span className={styles.error} role="alert">
        Could not load the world entities: {world.error.message}{' '}
        <Button type="button" variant="link" size="sm" onClick={() => void world.refetch()}>
          Retry
        </Button>
      </span>
    );
  }
  const entities = world.data?.entities ?? [];
  if (world.data && entities.length === 0) {
    return <span className={styles.hint}>The world of this version has no entities yet.</span>;
  }
  return (
    <NativeSelect value={value} aria-label="Entity" onChange={(e) => onChange(e.target.value)}>
      <option value="">{world.isLoading ? 'Loading…' : 'Choose entity…'}</option>
      {entities.map((e) => (
        <option key={e.key} value={e.key}>
          {e.name} ({e.key})
        </option>
      ))}
    </NativeSelect>
  );
};

/** Section select; for «World — entity» it adds the entity select of the version world. */
export const SeoTargetPicker: FC<{
  versionId: string;
  pick: SeoPick;
  label: string;
  onChange: (pick: SeoPick) => void;
  /** Sections not offered (a row does not offer its own). */
  exclude?: SeoTarget;
  /** No section chosen yet: the select shows «Choose section…» and the pick is not used. */
  unset?: boolean;
}> = ({ versionId, pick, label, onChange, exclude, unset = false }) => (
  <>
    <NativeSelect
      value={unset ? '' : pick.target}
      aria-label={label}
      onChange={(e) => {
        const target = SEO_TARGETS.find((t) => t === e.target.value);
        if (target) onChange({ target, entityKey: '' });
      }}
    >
      {unset && (
        <option value="" disabled>
          Choose section…
        </option>
      )}
      {SEO_TARGETS.filter((t) => t !== exclude).map((t) => (
        <option key={t} value={t}>
          {SEO_TARGET_LABELS[t]}
        </option>
      ))}
    </NativeSelect>
    {!unset && pick.target === 'world_entity' && (
      <EntitySelect
        versionId={versionId}
        value={pick.entityKey}
        onChange={(entityKey) => onChange({ ...pick, entityKey })}
      />
    )}
  </>
);
