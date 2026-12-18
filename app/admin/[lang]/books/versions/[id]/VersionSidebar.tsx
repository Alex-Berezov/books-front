'use client';

import type { FC } from 'react';
import {
  CategoriesPanel,
  PublishPanel,
  RightsContentHashPanel,
  RightsOverridePanel,
  TagsPanel,
} from '@/components/admin/books';
import type { BookVersionDetail } from '@/types/api-schema';
import styles from './VersionSidebar.module.scss';

interface VersionSidebarProps {
  version: BookVersionDetail;
  versionId: string;
  publishBlockedReason: string | null | undefined;
  onPublishSuccess: () => void;
  onUnpublishSuccess: () => void;
  onCategoriesChange: () => void;
  onTagsChange: () => void;
}

/** Боковая панель страницы версии: публикация, права, категории, жанры, подборки, теги. */
export const VersionSidebar: FC<VersionSidebarProps> = ({
  version,
  versionId,
  publishBlockedReason,
  onPublishSuccess,
  onUnpublishSuccess,
  onCategoriesChange,
  onTagsChange,
}) => (
  <aside className={styles.sidebar}>
    <PublishPanel
      onPublishSuccess={onPublishSuccess}
      onUnpublishSuccess={onUnpublishSuccess}
      publishBlockedReason={publishBlockedReason}
      status={version.status}
      versionId={versionId}
    />

    <div className={styles.sidebarSpacer} />

    <RightsOverridePanel bookId={version.bookId} status={version.status} versionId={versionId} />

    <div className={styles.sidebarSpacer} />

    <RightsContentHashPanel versionId={versionId} />

    <div className={styles.sidebarSpacer} />

    <CategoriesPanel
      onCategoriesChange={onCategoriesChange}
      selectedCategories={version.categories || []}
      versionId={versionId}
      type="category"
    />

    <div className={styles.sidebarSpacer} />

    <CategoriesPanel
      onCategoriesChange={onCategoriesChange}
      selectedCategories={version.categories || []}
      versionId={versionId}
      type="genre"
    />

    <div className={styles.sidebarSpacer} />

    <CategoriesPanel
      onCategoriesChange={onCategoriesChange}
      selectedCategories={version.categories || []}
      versionId={versionId}
      type="collection"
    />

    <div className={styles.sidebarSpacer} />

    <TagsPanel
      onTagsChange={onTagsChange}
      selectedTags={version.tags || []}
      versionId={versionId}
    />
  </aside>
);
