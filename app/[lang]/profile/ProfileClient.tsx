'use client';

import { useState, useEffect, useRef } from 'react';
import { User, Mail, Tag, Save, Upload, MessageSquare, Loader2, ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useMe, useUpdateProfile, useUserActivities, useUploadAvatar } from '@/api/hooks/useAuth';
import { Button } from '@/components/common/Button';
import { Skeleton, SkeletonBlock } from '@/components/common/Skeleton';
import { PageBackButton } from '@/components/public/navigation';
import { USER_ACTIVITIES_PAGE_SIZE } from '@/lib/constants/pagination';
import {
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  NICKNAME_PATTERN,
} from '@/lib/constants/profile';
import { publicErrorKey } from '@/lib/errors';
import { getLocaleTag } from '@/lib/i18n/lang';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { isOptimizableHost } from '@/lib/utils/image-host';
import { logError } from '@/lib/utils/log-error';
import { toast } from '@/lib/utils/toast';
import type { UserActivity, UserProfileResponse } from '@/types/api-schema';
import { HiddenNotice } from './HiddenNotice';
import styles from './profile.module.scss';

type ProfileBaseline = Pick<UserProfileResponse, 'name' | 'nickname' | 'avatarUrl'>;

export default function ProfileClient() {
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || 'en';
  const { t } = useTranslation();

  const { status } = useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Queries & Mutations
  const { data: user, isLoading: isUserLoading } = useMe({
    enabled: status === 'authenticated',
  });
  // Пагинация активности (`LEGACY-218`). Накопление страниц ведёт сам
  // `useInfiniteQuery`, а не состояние компонента: страницы не пропадают
  // на время дозагрузки, повторный приход страницы её заменяет, а не дублирует,
  // и отказ дозагрузки отличим от «активности больше нет».
  const {
    data: activitiesData,
    isLoading: isActivitiesLoading,
    isFetchingNextPage: isFetchingMoreActivities,
    hasNextPage: hasMoreActivities,
    fetchNextPage: fetchMoreActivities,
    isError: isActivitiesError,
    refetch: refetchActivities,
  } = useUserActivities(USER_ACTIVITIES_PAGE_SIZE, { enabled: status === 'authenticated' });

  const activities: UserActivity[] = activitiesData?.pages.flatMap((page) => page.items) ?? [];

  const updateProfileMutation = useUpdateProfile();
  const uploadAvatarMutation = useUploadAvatar();

  // Form states
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  // База сравнения «поле сменено» — последнее, что сохранено на сервере (`T222`): кэш `me` после
  // сохранения только инвалидируется, и пока он не перечитан (или перечитать не удалось), сравнение
  // с ним сочло бы возврат к прежнему значению «без изменений» и ничего не отправило.
  const [saved, setSaved] = useState<ProfileBaseline | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setNickname(user.nickname || '');
      setAvatarUrl(user.avatarUrl || '');
      setSaved({ name: user.name, nickname: user.nickname, avatarUrl: user.avatarUrl });
    }
  }, [user]);

  const handleAvatarClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploadPercent(0);
      const url = await uploadAvatarMutation.mutateAsync({
        file,
        onProgress: (percent) => setUploadPercent(percent),
      });
      setAvatarUrl(url);
      setUploadPercent(null);
      toast.success(t('profile.avatarUploaded'));
    } catch {
      setUploadPercent(null);
      toast.error(t('profile.uploadError'));
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // В запрос уходит только сменённое поле (`T94`, `LEGACY-471`, `T222`): сохранённое значение,
    // которое ручка сегодня отбила бы, при повторной отправке запирало бы смену остальных полей.
    // Ник: ручка режет ник длиннее 30, а сохранённый до потолка ник запер бы имя и аватар.
    const trimmedNickname = nickname.trim();
    const nicknameChanged = trimmedNickname !== (saved?.nickname ?? '').trim();
    // Шаблон и длина 3–30 проверяются до запроса и только у сменённого ника (`T222`): несменённый
    // не уходит вовсе, и сохранённый до правил ник не запирает имя и аватар.
    if (nicknameChanged && trimmedNickname) {
      if (!NICKNAME_PATTERN.test(trimmedNickname)) {
        toast.error(t('profile.invalidNickname'));
        return;
      }
      if (
        trimmedNickname.length < NICKNAME_MIN_LENGTH ||
        trimmedNickname.length > NICKNAME_MAX_LENGTH
      ) {
        toast.error(
          t('profile.nicknameLength', { min: NICKNAME_MIN_LENGTH, max: NICKNAME_MAX_LENGTH })
        );
        return;
      }
    }
    // Имя: ручка требует 2–100 знаков. Имя Google, сохранённое до обрезки (больше 100)
    // или из одного знака, при каждой отправке запирало бы смену ника и аватара.
    const trimmedName = name.trim();
    const nameChanged = trimmedName !== (saved?.name ?? '').trim();
    // Стёртое сохранённое значение ручка не снимает: пустое поле уходит как «не менять»
    // (`T232`, решение арбитра `T232 | LEGACY-471 | ник`). Форма говорит об этом до запроса,
    // а не сообщает об успехе при неизменном профиле.
    if (nicknameChanged && !trimmedNickname) {
      toast.error(t('profile.nicknameCannotBeCleared'));
      return;
    }
    if (nameChanged && !trimmedName) {
      toast.error(t('profile.nameCannotBeCleared'));
      return;
    }

    // Аватар уходит, только если он сменён загрузкой (`T94`, решение арбитра 03.10.2026): ручка
    // проверяет `avatarUrl` как абсолютный http(s), а адрес, сохранённый до этого правила,
    // при повторной отправке запер бы смену имени и ника. Без ключа ручка аватар не трогает.
    const trimmedAvatarUrl = avatarUrl.trim();
    const avatarChanged = trimmedAvatarUrl !== (saved?.avatarUrl ?? '').trim();

    try {
      const updated = await updateProfileMutation.mutateAsync({
        name: nameChanged ? trimmedName || undefined : undefined,
        nickname: nicknameChanged ? trimmedNickname || undefined : undefined,
        avatarUrl: avatarChanged ? trimmedAvatarUrl || undefined : undefined,
      });
      if (updated) {
        setSaved({ name: updated.name, nickname: updated.nickname, avatarUrl: updated.avatarUrl });
      }
      toast.success(t('profile.updateSuccess'));
    } catch (err: unknown) {
      // Английский текст отказа посетителю не показываем (`LEGACY-053`), но занятый
      // никнейм — самый частый отказ этой формы, и он обязан быть различим.
      logError('profile.update', err);
      toast.error(
        t(
          publicErrorKey(err, {
            fallback: 'profile.updateError',
            conflict: 'profile.nicknameTaken',
            validation: 'profile.checkFields',
          })
        )
      );
    }
  };

  // Loading skeleton state
  if (status === 'loading' || (status === 'authenticated' && isUserLoading)) {
    return (
      <div className={styles.pageContainer}>
        <div className={styles.container}>
          <div className={styles.header}>
            <SkeletonBlock className={styles.skeletonTitle} />
          </div>
          <div className={styles.profileLayoutGrid}>
            <div className={styles.profileCard}>
              <Skeleton rows={6} />
            </div>
            <div className={styles.activitiesCard}>
              <Skeleton rows={6} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Guest Redirect screen
  if (status === 'unauthenticated' || !user) {
    return (
      <div className={styles.pageContainer}>
        <div className={styles.container}>
          <PageBackButton lang={lang} />
        </div>
        <div className={styles.unauthContainer}>
          <User className={styles.unauthIcon} size={48} />
          <h1 className={styles.unauthTitle}>{t('profile.unauthTitle')}</h1>
          <p className={styles.unauthText}>{t('profile.unauthText')}</p>
          <Button
            variant="primary"
            size="lg"
            onClick={() => router.push(`/${lang}/auth/sign-in?callbackUrl=/${lang}/profile`)}
          >
            {t('profile.signIn')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.pageContainer}>
      <div className={styles.container}>
        <PageBackButton lang={lang} />

        <h1 className={styles.headerTitle}>{t('profile.cabinet')}</h1>

        <div className={styles.profileLayoutGrid}>
          {/* Settings Section */}
          <div className={styles.profileCard}>
            <form onSubmit={handleFormSubmit} className={styles.profileForm}>
              {/* Avatar Selector */}
              <div className={styles.avatarRow}>
                <button
                  type="button"
                  className={styles.avatarWrapper}
                  onClick={handleAvatarClick}
                  aria-label={t('profile.changeAvatar')}
                >
                  {avatarUrl ? (
                    <Image
                      src={avatarUrl}
                      alt={t('a11y.userAvatar')}
                      width={110}
                      height={110}
                      className={styles.avatarImage}
                      unoptimized={!isOptimizableHost(avatarUrl)}
                    />
                  ) : (
                    <div className={styles.avatarPlaceholder}>
                      {(name || user.email).charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className={styles.avatarHoverOverlay}>
                    <Upload size={16} />
                    <span>{uploadPercent !== null ? `${uploadPercent}%` : ''}</span>
                  </div>
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                />
              </div>

              {/* Email (Readonly) */}
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="profile-email">
                  {t('profile.email')}
                </label>
                <div className={styles.inputWrapper}>
                  <Mail size={16} className={styles.inputIcon} />
                  <input
                    id="profile-email"
                    type="email"
                    className={`${styles.input} ${styles.inputDisabled}`}
                    value={user.email}
                    disabled
                    readOnly
                  />
                </div>
              </div>

              {/* Name */}
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="profile-name">
                  {t('profile.name')}
                </label>
                <div className={styles.inputWrapper}>
                  <User size={16} className={styles.inputIcon} />
                  <input
                    id="profile-name"
                    type="text"
                    className={styles.input}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={50}
                  />
                </div>
              </div>

              {/* Nickname */}
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="profile-nickname">
                  {t('profile.nickname')}
                </label>
                <div className={styles.inputWrapper}>
                  <Tag size={16} className={styles.inputIcon} />
                  <input
                    id="profile-nickname"
                    type="text"
                    className={styles.input}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    maxLength={NICKNAME_MAX_LENGTH}
                    placeholder={t('profile.nicknamePlaceholder')}
                    aria-describedby="profile-nickname-hint"
                  />
                </div>
                <span id="profile-nickname-hint" className={styles.hint}>
                  {t('profile.nicknameHint')}
                </span>
              </div>

              <Button
                variant="primary"
                type="submit"
                loading={updateProfileMutation.isPending}
                leftIcon={<Save size={16} />}
                className={styles.saveBtn}
              >
                {updateProfileMutation.isPending ? t('profile.saving') : t('profile.save')}
              </Button>
            </form>
          </div>

          {/* Activities Section */}
          <div className={styles.activitiesCard}>
            <h2 className={styles.sectionTitle}>{t('profile.myActivities')}</h2>
            <p className={styles.sectionDesc}>{t('profile.activitiesDesc')}</p>

            {isActivitiesLoading && activities.length === 0 ? (
              <div className={styles.loadingSpinner}>
                <Loader2 className={styles.spinner} size={28} />
              </div>
            ) : isActivitiesError && activities.length === 0 ? (
              // Отказ первой страницы — это отказ, а не пустая активность:
              // «вы ещё ничего не писали» на месте 500 читается как пропажа данных.
              <div className={styles.emptyActivities}>
                <p>{t('common.serverError')}</p>
                <Button variant="secondary" onClick={() => void refetchActivities()}>
                  {t('common.retry')}
                </Button>
              </div>
            ) : activities.length > 0 ? (
              <div className={styles.activitiesList}>
                {activities.map((activity) => (
                  <div key={activity.id} className={styles.activityItem}>
                    {activity.bookVersion && (
                      <div className={styles.bookHeader}>
                        {activity.bookVersion.coverImageUrl ? (
                          <Image
                            src={activity.bookVersion.coverImageUrl}
                            alt={activity.bookVersion.title}
                            width={32}
                            height={46}
                            className={styles.bookCover}
                            unoptimized={!isOptimizableHost(activity.bookVersion.coverImageUrl)}
                          />
                        ) : (
                          <div className={styles.bookCoverPlaceholder}>
                            {activity.bookVersion.title.charAt(0)}
                          </div>
                        )}
                        <div className={styles.bookMeta}>
                          <Link
                            href={`/${lang}/book/${activity.bookVersion.slug}`}
                            className={styles.bookLink}
                          >
                            {activity.bookVersion.title}
                          </Link>
                          <span className={styles.bookAuthor}>{activity.bookVersion.author}</span>
                        </div>
                      </div>
                    )}

                    {/* Parent reference if replied */}
                    {activity.parent && (
                      <div className={styles.parentReference}>
                        <MessageSquare size={12} />
                        <span>
                          {t('profile.repliedTo')} @
                          {activity.parent.user.nickname ||
                            activity.parent.user.name ||
                            t('common.anonymousUser')}
                          :
                        </span>
                        <p className={styles.parentText}>&ldquo;{activity.parent.text}&rdquo;</p>
                      </div>
                    )}

                    {/* Скрытая модератором запись остаётся на странице автора,
                        но помечена явно: молчаливое исчезновение ветки ответов
                        неотличимо от пропажи данных (`LEGACY-212`). */}
                    {activity.isHidden && <HiddenNotice text={t('profile.hiddenByModerator')} />}

                    <p className={styles.activityText}>{activity.text}</p>
                    <span className={styles.activityDate}>
                      {new Date(activity.createdAt).toLocaleDateString(getLocaleTag(lang), {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>

                    {/* Replies count */}
                    {activity.replies && activity.replies.length > 0 && (
                      <div className={styles.repliesBlock}>
                        <span className={styles.repliesTitle}>
                          {t('profile.replies')} ({activity.replies.length})
                        </span>
                        <div className={styles.repliesList}>
                          {activity.replies.map((reply) => (
                            <div key={reply.id} className={styles.replyItem}>
                              <span className={styles.replyAuthor}>
                                @
                                {reply.user.nickname ||
                                  reply.user.name ||
                                  t('common.anonymousUser')}
                              </span>
                              {reply.isHidden && (
                                <HiddenNotice text={t('profile.replyHiddenByModerator')} />
                              )}
                              <p className={styles.replyText}>{reply.text}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {/* Отказ дозагрузки не выдаётся за конец списка: уже показанное
                    остаётся на экране, а кнопка переключается на повтор.
                    Кнопка — из дизайн-системы: своя полоса во всю ширину рядом
                    с `Button` в той же секции разъезжается при первой же правке
                    вторичной кнопки (найдено ревью в этом заходе). */}
                {isActivitiesError ? (
                  <Button variant="ghost" fullWidth onClick={() => void refetchActivities()}>
                    {t('common.retry')}
                  </Button>
                ) : (
                  hasMoreActivities && (
                    <Button
                      variant="ghost"
                      fullWidth
                      loading={isFetchingMoreActivities}
                      // `loading` у `Button` рисует индикатор, но атрибут
                      // `disabled` не ставит: без явного запрета повторные клики
                      // по кнопке уходят в дозагрузку второй и третий раз
                      // (поймано посадкой ниже).
                      disabled={isFetchingMoreActivities}
                      onClick={() => void fetchMoreActivities()}
                    >
                      {t('profile.loadMore')}
                    </Button>
                  )
                )}
              </div>
            ) : (
              <div className={styles.emptyActivities}>
                <p>{t('profile.noActivities')}</p>
                <Link href={`/${lang}/catalog`} passHref legacyBehavior>
                  <Button variant="secondary" rightIcon={<ArrowRight size={16} />}>
                    {t('profile.exploreCatalog')}
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
