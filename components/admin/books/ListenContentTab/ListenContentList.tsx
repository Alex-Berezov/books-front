import type { FC } from 'react';
import { Button } from '@/components/admin/common/Button';
import { formatDuration } from '@/lib/utils/audio';
import type { AudioChapter } from '@/types/api-schema';
import styles from '../ReadContentTab/ReadContentTab.module.scss';

interface ListenContentListProps {
  chapters: AudioChapter[];
  totalDurationSeconds: number;
  /** The list is being reloaded. `loading`, not `disabled`: the clicked button keeps focus (LEGACY-041) */
  isEditLoading: boolean;
  onEditChapter: (id: string) => Promise<void>;
  onDeleteChapter: (id: string) => void;
}

export const ListenContentList: FC<ListenContentListProps> = (props) => {
  const { chapters, totalDurationSeconds, isEditLoading, onEditChapter, onDeleteChapter } = props;

  return (
    <>
      <div className={styles.chaptersList}>
        {chapters.map((chapter) => (
          <div key={chapter.id} className={styles.chapterItem}>
            <div className={styles.chapterInfo}>
              <div className={styles.chapterTitle}>
                {chapter.number}. {chapter.title || 'Untitled Audio Chapter'}
              </div>
              <div className={styles.chapterMeta}>{formatDuration(chapter.duration)}</div>
            </div>

            <div className={styles.chapterActions}>
              <Button
                variant="ghost"
                size="sm"
                loading={isEditLoading}
                onClick={() => void onEditChapter(chapter.id)}
              >
                ✏️ Edit
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onDeleteChapter(chapter.id)}>
                🗑️ Delete
              </Button>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.totalDuration}>
        Total duration: <strong>{formatDuration(totalDurationSeconds)}</strong>
      </div>
    </>
  );
};
