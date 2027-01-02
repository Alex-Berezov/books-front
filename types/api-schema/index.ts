/**
 * API Schema Types
 *
 * Temporary types for working with API until generation from OpenAPI.
 * TODO (M2): Replace with auto-generated types from production API
 *
 * @see https://api.bibliaris.com/docs-json (when available)
 */

// Common types
export type {
  ISODate,
  ImportResult,
  PageType,
  PaginatedResponse,
  PaginatedResult,
  PaginationInfo,
  PaginationInfoWithNext,
  PaginationMeta,
  PublicationStatus,
  RoleName,
  SlugRedirectResponse,
  SupportedLang,
  UUID,
  VersionType,
} from './common';

// Auth
export type { AuthResponse, LoginRequest, RefreshRequest, RefreshResponse } from './auth';

// User
export type {
  User,
  UsersResponse,
  UserMeResponse,
  UserProfileResponse,
  UserRoleResponse,
  UpdateProfileRequest,
  UserActivityBookVersion,
  UserActivityParentOrChildComment,
  UserActivity,
  GetUserActivitiesParams,
  UserActivitiesResponse,
  CreateUserRequest,
  GetUsersParams,
  UpdateUserRequest,
} from './user';

// Books
export type {
  BookCardModel,
  BookCardsResponse,
  BookContainerVersion,
  BookDetailResponse,
  BookDetailVersion,
  BookListItem,
  BookListVersion,
  BookOverview,
  BookOverviewSeoEntry,
  BookSummaryDetail,
  BookSummarySectionAdmin,
  BookSummarySectionCreateResponse,
  BookSummarySectionList,
  BookSummarySectionListItem,
  BookSummarySectionPage,
  BookSummarySectionsSitemapItem,
  BookSummarySectionUpdateResponse,
  BookSummarySectionWarning,
  BookVersion,
  BookVersionDetail,
  CheckBookSlugResponse,
  DeleteBookResponse,
  CreateBookVersionRequest,
  CreateBookSummarySectionRequest,
  DeleteBookSummarySectionRequest,
  ReaderBootstrapChapter,
  ReaderBootstrapResponse,
  RelatedBooksResponse,
  UpdateBookVersionRequest,
  ReorderBookSummarySectionsRequest,
  UpdateBookSummarySectionRequest,
  ExpectedRow,
  UpsertBookSummaryBriefRequest,
  UpsertBookSummaryRequest,
  VersionPreview,
} from './books';

// Chapters (text)
export type {
  Chapter,
  ChapterDetail,
  CreateChapterRequest,
  UpdateChapterRequest,
} from './chapters';

// Audio Chapters
export type {
  AudioChapter,
  AudioChapterDetail,
  AudioChaptersListResponse,
  CreateAudioChapterRequest,
  GetAudioChaptersParams,
  PublicAudioChapter,
  PublicAudioChaptersListResponse,
  ReorderAudioChaptersRequest,
  UpdateAudioChapterRequest,
} from './audioChapters';

// Categories
export type {
  AttachCategoryRequest,
  Category,
  CategoryBookCardsResponse,
  CategoryBooksResponse,
  CategoryListItem,
  CategoryTranslation,
  CategoryTree,
  CategoryType,
  CreateCategoryRequest,
  CreateCategoryTranslationRequest,
  DetachCategoryRequest,
  UpdateCategoryRequest,
  UpdateCategoryTranslationRequest,
  VersionCategoryLink,
} from './categories';

// Tags
export type {
  AttachTagRequest,
  CreateTagRequest,
  CreateTagTranslationRequest,
  DetachTagRequest,
  RelatedTerm,
  RelatedTerms,
  Tag,
  TagBookCardsResponse,
  TagBooksResponse,
  TagListItem,
  TagTranslation,
  UpdateTagRequest,
  UpdateTagTranslationRequest,
  VersionTagLink,
} from './tags';

// Media
export type {
  DeleteMediaResponse,
  GetMediaParams,
  MediaResponse,
  UploadMediaResponse,
  MediaFile,
  MediaListResponse,
  MediaType,
} from './media';

// Uploads
export type {
  ConfirmUploadRequest,
  MediaAsset,
  PresignUploadRequest,
  PresignUploadResponse,
  UploadAssetType,
  UploadLimits,
  UploadLimitsCategory,
  UploadsConfirmResponse,
} from './uploads';

// Pages (CMS)
export type {
  BookCollection,
  BookCollectionData,
  BookCollectionPosition,
  BookCollectionTaxonomy,
  CheckPageSlugResponse,
  CreatePageRequest,
  PageGroup,
  PageResponse,
  PageTranslation,
  SeoData,
  SeoInput,
  SeoResolveRequest,
  SeoResolveResponse,
  UpdatePageRequest,
} from './pages';

// Bookshelf & Reading Progress
export type {
  AddToBookshelfRequest,
  BookshelfEntry,
  BookshelfItemDto,
  BookshelfListResponse,
  BookVersionPreview,
  ReadingProgress,
  UpdateAudioProgressRequest,
  UpdateProgressRequest,
} from './bookshelf';

// Ratings
export type { RateBookResponse, UserRatingResponse } from './rating';

// Contributors (admin catalog, link response)
export type {
  Contributor,
  ContributorLink,
  ContributorListResponse,
  CreateContributorPayload,
  DeleteContributorResponse,
  LinkRightsComponentContributorPayload,
  LinkSourceEditionContributorPayload,
  QueryContributorsParams,
  UpdateContributorPayload,
} from './contributors';

// Book version contributors
export type { BookVersionContributor, ContributorRole } from './book-version-contributors';

// Rights claims
export type {
  ApplyClaimBlockRequest,
  ApplyClaimBlockScope,
  AssignRightsClaimRequest,
  ChangeRightsClaimStatusRequest,
  CreateClaimAttachmentRequest,
  CreateRightsClaimRequest,
  LiftClaimBlockRequest,
  LinkClaimComponentRequest,
  QueryRightsClaimsParams,
  RecordClaimResponseRequest,
  RecordCounterNoticeRequest,
  ReopenRightsClaimRequest,
  ResolveRightsClaimRequest,
  RightsClaim,
  RightsClaimAccessBlock,
  RightsClaimAttachment,
  RightsClaimAttachmentType,
  RightsClaimBlockScope,
  RightsClaimBlockStatus,
  RightsClaimChannel,
  RightsClaimComponentRef,
  RightsClaimEvent,
  RightsClaimEventType,
  RightsClaimResolution,
  RightsClaimSeverity,
  RightsClaimStatus,
  RightsClaimSummary,
  RightsClaimType,
  RightsClaimantType,
  RightsClaimsListResponse,
  UpdateRightsClaimRequest,
} from './rights-claims';

// Book rights dashboard
export type {
  BookRightsDashboard,
  BookRightsDashboardReview,
  BookRightsDashboardVersionListItem,
} from './book-rights';

// Persons (contributors)
export type {
  CreatePersonPayload,
  Person,
  PersonListResponse,
  PersonTranslation,
  PersonType,
  QueryPersonsParams,
  RightsProfilePersonSummary,
  UpdatePersonPayload,
} from './persons';

// Views
export type { CreateViewResponse, RecordViewRequest, ViewSource } from './views';

// Comments
export type {
  Comment,
  CommentStatus,
  GetCommentsParams,
  CommentsResponse,
  ModerateCommentRequest,
  CreateReplyRequest,
  CommentAuthor,
  CommentUser,
  ClientComment,
  ClientCommentBare,
  ClientCommentChild,
  CreateCommentRequest,
  GetBookCommentsParams,
  BookCommentsResponse,
  ToggleLikeRequest,
  ToggleLikeResponse,
  LikeCountResponse,
} from './comments';

// Authors
export type {
  Author,
  AuthorFaq,
  AuthorLetter,
  AuthorListItem,
  AuthorListTranslation,
  AuthorQuote,
  AuthorTranslation,
  AuthorGender,
  AuthorAdaptationKind,
  AuthorPhotoCredit,
  AuthorFacts,
  AuthorNotableWork,
  AuthorStartHere,
  AuthorTimelineEvent,
  AuthorInfluenceRef,
  AuthorInfluences,
  AuthorAward,
  AuthorAdaptation,
  AuthorFunFact,
  AuthorSource,
  AuthorSlugWarning,
  AuthorSaveResponse,
  AuthorPromptName,
  AuthorPromptBook,
  AuthorPromptBooks,
  AuthorPromptInputs,
  PublicAuthorAlternate,
  PublicAuthorBook,
  PublicAuthorDetail,
  PublicSimilarAuthor,
  PublicAuthorPageBook,
  PublicAuthorPageAuthorLink,
  PublicAuthorPhotoCredit,
  PublicAuthorFacts,
  PublicAuthorNotableWork,
  PublicAuthorStartHere,
  PublicAuthorTimelineEvent,
  PublicAuthorInfluenceRef,
  PublicAuthorInfluences,
  PublicAuthorAward,
  PublicAuthorAdaptation,
  PublicAuthorQuote,
  CreateAuthorRequest,
  UpdateAuthorRequest,
  CheckAuthorSlugResponse,
} from './authors';

// Rights Intakes
export type {
  RightsIntake,
  RightsIntakeStatus,
  RightsSourceProvider,
  RightsSourceTextType,
  RightsIntakesListResponse,
  CreateRightsIntakeRequest,
  UpdateRightsIntakeRequest,
  ChangeRightsIntakeStatusRequest,
  PublicationGateResult,
  RightsContentHashCheck,
  GetRightsIntakesParams,
  RightsApprovalDecision,
  RightsProfileContributor,
  RightsProfileContributorEvent,
  UpdateRightsGeoBlockRequest,
  RightsFileDescriptor,
  RightsFileLimits,
  SupersedeRightsEvidenceResponse,
  RightsProfileDetail,
  RightsProfileList,
  RightsIntakeReadiness,
  CreateRightsReviewImportRequest,
  RightsAgentManifest,
  RightsReviewImportDetail,
  RightsReviewImportRecord,
  RightsReviewImportsListResponse,
  ListRightsReviewImportsParams,
  CreateBookFromClearanceRequest,
  CreateBookFromClearanceResponse,
  RightsAction,
  UpdateRightsActionRequest,
  EditionRights,
  SourceEdition,
} from './rights-intake';

// Rights agent tokens and notifications
export type {
  CreateRightsAgentTokenRequest,
  ListRightsAgentSubmissionsParams,
  ListRightsAgentTokensParams,
  ListRightsNotificationsParams,
  RevokeRightsAgentTokenRequest,
  RightsAgentSubmission,
  RightsAgentSubmissionsListResponse,
  RightsAgentToken,
  RightsAgentTokenIssued,
  RightsAgentTokensListResponse,
  RightsNotification,
  RightsNotificationsListResponse,
  RightsNotificationsMarkAllReadResponse,
  RightsNotificationsUnreadCount,
} from './rights-agent';

// Rights lawyer review
export type {
  AddLawyerReviewNoteRequest,
  AssignLawyerReviewRequest,
  CreateLawyerRequest,
  CreateLegalOpinionRequest,
  DecideLawyerReviewRequest,
  LawyerConditionInput,
  LawyerExpiryScanResult,
  ListLawyerReviewsParams,
  ListLawyersParams,
  ReasonRequest,
  RequestLawyerReviewRequest,
  RequireLawyerReviewRequest,
  RightsLawyerDetail,
  RightsLawyerReviewDetail,
  RightsLawyerReviewsListResponse,
  RightsLawyersListResponse,
  RightsLegalOpinion,
  RiskAssessmentSnapshot,
  SatisfyConditionRequest,
  UpdateLawyerRequest,
  VersionLawyerReview,
} from './rights-lawyer';

// GeoIP market blocking
export type {
  CheckGeoBlockAccessRequest,
  GeoAccessCheckResult,
  GeoBlockRule,
  GeoBlockRulesResponse,
  GeoBlockRulesSummary,
  GeoBlockScope,
  VerifyGeoBlockRulesRequest,
} from './geo-block';

// Rights Licenses (Phase 15)
export type {
  CountryCoverageResult,
  CreateRightsLicenseRequest,
  LicenseCoverageResult,
  LicenseCoverageStatus,
  LicenseIssue,
  LinkRightsLicenseRequest,
  QueryRightsLicensesParams,
  RevokeRightsLicenseRequest,
  RightsLicense,
  RightsLicenseEvent,
  RightsLicenseEventType,
  RightsLicenseLink,
  RightsLicenseLinkType,
  RightsLicenseMediaFormat,
  RightsLicenseStatus,
  RightsLicenseSummary,
  RightsLicenseTerritoryScope,
  RightsLicenseType,
  RightsLicensesListResponse,
  UpdateRightsLicenseRequest,
} from './rights-licenses';

// Automatic Recheck (Phase 18)
export type {
  CompleteRecheckTaskRequest,
  CreateLegalChangeRequest,
  CreateRecheckTaskRequest,
  DismissRecheckTaskRequest,
  ListLegalChangesParams,
  ListRecheckTasksParams,
  ListScanRunsParams,
  RightsLegalChange,
  RightsLegalChangeDetail,
  RightsLegalChangeStatus,
  RightsLegalChangeType,
  RightsLegalChangesListResponse,
  RightsRecheckEvent,
  RightsRecheckEventType,
  RightsRecheckGateReason,
  RightsRecheckPolicy,
  RightsRecheckReason,
  RightsRecheckReminderStage,
  RightsRecheckResolution,
  RightsRecheckScanRun,
  RightsRecheckScanRunsListResponse,
  RightsRecheckScanStatus,
  RightsRecheckSchedule,
  RightsRecheckScheduleWithTasks,
  RightsRecheckSeverity,
  RightsRecheckStatus,
  RightsRecheckTask,
  RightsRecheckTaskDetail,
  RightsRecheckTaskTargets,
  RightsRecheckTasksListResponse,
  RightsRecheckTriggerSource,
  RightsReviewChainDiff,
  RightsReviewChainItem,
  RightsReviewChainResponse,
  SnoozeRecheckTaskRequest,
  UpdateLegalChangeRequest,
  UpdateRecheckScheduleRequest,
  VersionRecheckEvaluation,
} from './rights-recheck';

// Book analysis (F03-1, 17.10.2026)
export type {
  BookAnalysisAdaptation,
  BookAnalysisAdaptationKind,
  BookAnalysisBlocks,
  BookAnalysisCharacter,
  BookAnalysisClaimClosure,
  BookAnalysisClaimClosures,
  BookAnalysisDetail,
  BookAnalysisFacts,
  BookAnalysisFaq,
  BookAnalysisKeyQuote,
  BookAnalysisMisreading,
  BookAnalysisQuote,
  BookAnalysisRelation,
  BookAnalysisRole,
  BookAnalysisSaveResponse,
  BookAnalysisSource,
  BookAnalysisStyle,
  BookAnalysisSymbol,
  BookAnalysisTheme,
  BookAnalysisThemeQuote,
  BookAnalysisTimelineEvent,
  BookAnalysisTimelineKind,
  BookAnalysisWarning,
  BookAnalysisWarningCode,
  ChapterTitle,
  SaveBookAnalysisRequest,
} from './book-analysis';

// Book world (F08-1, 14.11.2026)
export type {
  AcceptWorldImageRequest,
  BookOverviewWorldKey,
  BookWorldAdaptation,
  BookWorldAlternate,
  BookWorldArc,
  BookWorldArcStage,
  BookWorldChapterCount,
  BookWorldChapterExclusion,
  BookWorldCharacterFields,
  BookWorldCoPresence,
  BookWorldCompare,
  BookWorldEditor,
  BookWorldEntity,
  BookWorldEntityInput,
  BookWorldEntityResponse,
  BookWorldEntitySaveResponse,
  BookWorldEntitySummary,
  BookWorldListEntity,
  BookWorldExpected,
  BookWorldFaq,
  BookWorldGeoCheck,
  BookWorldImage,
  BookWorldListResponse,
  BookWorldMap,
  BookWorldMapPoint,
  BookWorldMapTile,
  BookWorldMentions,
  BookWorldObjectCard,
  BookWorldObjectFields,
  BookWorldPairFields,
  BookWorldPlaceCard,
  BookWorldPlaceFields,
  BookWorldPlaceScene,
  BookWorldPoint,
  BookWorldProfile,
  BookWorldQuote,
  BookWorldRelation,
  BookWorldRole,
  BookWorldSaveResponse,
  BookWorldScene,
  BookWorldSource,
  BookWorldWarning,
  MarkBookWorldReadRequest,
  SaveBookWorldEntityRequest,
  SaveBookWorldRequest,
  SetBookWorldFlagsRequest,
  WorldBeaconRequest,
  WorldEntityType,
  WorldGeoReason,
  WorldImageFile,
  WorldImageState,
  WorldPlaceKind,
  WorldSitemapEntity,
  WorldSitemapItem,
  WorldStatEvent,
  WorldStatsResponse,
  WorldStatsRow,
} from './book-world';

// Rights publication override (admin last resort, 27.09.2026)
export type {
  GrantRightsOverrideRequest,
  RevokeRightsOverrideRequest,
  RightsPublicationOverride,
  RightsPublicationOverrideState,
} from './rights-override';

// LLM pipeline settings (F05-1s, admin only)
export type {
  LlmBudget,
  LlmModel,
  LlmModelsResponse,
  LlmMoney,
  LlmOperation,
  LlmStageSetting,
  LlmStageSettingsResponse,
  LlmStatus,
  UpdateLlmBudgetRequest,
  UpdateLlmStageSettingRequest,
} from './llm';

// Translation compare of models on a chapter (F05-3, admin only)
export type {
  CompareContextLine,
  StartTranslationCompareRequest,
  TranslationCompare,
  TranslationCompareEstimate,
  TranslationCompareListItem,
  TranslationCompareListResponse,
  TranslationCompareModelStatus,
  TranslationCompareParams,
  TranslationCompareResult,
} from './translation';

// Translation run over the whole book (F05-7, admin only)
export type {
  DossierContextLine,
  ResumeTranslationRunRequest,
  StartTranslationRunRequest,
  TranslationBlockReason,
  TranslationChapterStatus,
  TranslationFinalCheckStatus,
  TranslationReportChapter,
  TranslationReportFinding,
  TranslationReportLanguage,
  TranslationRun,
  TranslationRunAuthor,
  TranslationRunEstimate,
  TranslationRunEstimateParams,
  TranslationRunLanguage,
  TranslationRunLanguageEstimate,
  TranslationRunLanguageResult,
  TranslationRunLanguageStatus,
  TranslationRunAnalysis,
  TranslationRunWorld,
  TranslationRunSummary,
  TranslationRunSummaryStatus,
  TranslationRunListItem,
  TranslationRunListParams,
  TranslationRunListResponse,
  TranslationRunReport,
  TranslationRunStage,
  TranslationRunStageModel,
  TranslationRunStageModels,
  TranslationSource,
  TranslationTarget,
  TranslationTargetReason,
} from './translation';

// Pieces of a run: original | translation, retry, edit (F05-7v, admin only)
export type {
  EditTranslationChunkRequest,
  RetryTranslationChunkRequest,
  TranslationChunk,
  TranslationChunkBlock,
  TranslationChunkEdited,
  TranslationChunkRetry,
  TranslationChunkRetryStarted,
  TranslationChunks,
  TranslationChunksChapter,
  TranslationChunkStatus,
} from './translation';

// Book dossier and language glossary, read only (F05-2, F05-7v, admin only)
export type {
  BookDossierStatus,
  DossierCharacter,
  DossierData,
  DossierEntity,
  DossierEstimate,
  DossierStatus,
  Glossary,
  GlossaryData,
  GlossaryEntry,
} from './dossier';

// Shared by the runs from the dossier (F06, F07), admin only
export type {
  AutoTextRead,
  AutoTextRunKind,
  ContentDraftAcceptAll,
  ContentDraftProposal,
  MarkAutoTextReadRequest,
  ContentDraftRun,
  ContentDraftDiscardRun,
  ContentDraftStatus,
  StartContentDraftRequest,
} from './content-draft';

// Summary run «Write Summary» (F06-2, F06-3), admin only
export type {
  AcceptAllItemsRequest,
  AcceptSummaryItemRequest,
  RegenerateSummaryItemRequest,
  SummaryAcceptAllStopBody,
  SummaryChapterChangeBody,
  SummaryChapterRange,
  SummaryFieldChangedBody,
  SummaryWrite,
  SummaryWriteEstimate,
  SummaryWriteItem,
  SummaryWriteOutcome,
  SummaryWriteOwns,
  SummaryWriteRemark,
  SummaryWriteRemarkCode,
  SummaryWriteReview,
  SummaryWriteState,
  SummaryWriteTarget,
  SummaryWriteVerdict,
} from './summary-write';

// Revise run «Revise» of summary and analysis (F10-1): start admin and content_manager, accept admin
export type {
  StartTextReviseRequest,
  TextRevise,
  TextReviseAnalysisBlock,
  TextReviseEstimate,
  TextReviseEstimateRequest,
  TextReviseItem,
  TextReviseNothingReason,
  TextReviseOutcome,
  TextReviseRemark,
  TextReviseRemarkCode,
  TextReviseReview,
  TextReviseRun,
  TextReviseRunItem,
  TextReviseTarget,
  TextReviseTargetEstimate,
  TextReviseTargetRequest,
  TextReviseVerdict,
} from './text-revise';

// Analysis run «Write Analysis» (F07-3a), admin only
export type {
  AnalysisAcceptAll,
  AnalysisAcceptAllSkipCode,
  AnalysisAcceptAllSkipped,
  AnalysisBlockChangedBody,
  AnalysisWrite,
  AnalysisWriteDroppedQuote,
  AnalysisWriteDroppedSource,
  AnalysisWriteEstimate,
  AnalysisWriteFix,
  AnalysisWriteFixCode,
  AnalysisWriteItem,
  AnalysisWriteItemOutcome,
  AnalysisWriteRefusedBody,
  AnalysisWriteRemark,
  AnalysisWriteRemarkCode,
  AnalysisWriteReview,
  AnalysisWriteState,
  AnalysisWriteStep,
  AnalysisWriteStepNumber,
  AnalysisWriteTarget,
  AnalysisWriteValue,
  AnalysisWriteVerdict,
} from './analysis-write';

// World run «Write World» (F08-4b), admin only
export type {
  WorldAcceptAll,
  WorldAcceptAllSkipCode,
  WorldAcceptAllSkipped,
  WorldBlockChangedBody,
  WorldWrite,
  WorldWriteBlock,
  WorldWriteCandidate,
  WorldWriteDroppedQuote,
  WorldWriteDroppedSource,
  WorldWriteEstimate,
  WorldWriteEventsOff,
  WorldWriteFix,
  WorldWriteFixCode,
  WorldWriteItem,
  WorldWriteItemOutcome,
  WorldWriteLeftOut,
  WorldWriteObjectsOff,
  WorldWritePair,
  WorldWritePairsOff,
  WorldWritePlace,
  WorldWritePlaceValue,
  WorldWritePlacesOff,
  WorldWriteRemark,
  WorldWriteRemarkCode,
  WorldWriteReview,
  WorldWriteSkipReason,
  WorldWriteState,
  WorldWriteStep,
  WorldWriteStepKind,
  WorldWriteTermsOff,
  WorldWriteValue,
  WorldWriteVerdict,
} from './world-write';

// SEO core (F09-1): admin SEO tab
export type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  SeoBulkResult,
  SeoCore,
  SeoCoreSection,
  SeoCoreWrite,
  SeoCoreWriteEstimate,
  SeoCoreWriteState,
  SeoCoreWriteStep,
  SeoCoreWriteStepName,
  SeoCoverage,
  SeoCoverageWarning,
  SeoCoverageWarningKind,
  SeoEntityCoverage,
  SeoIntent,
  SeoKeyword,
  SeoKeywordCoverage,
  SeoKeywordEntity,
  SeoKeywordOrigin,
  SeoKeywordUsage,
  SeoMetaProposal,
  SeoMetaWrite,
  SeoMetaWriteEstimate,
  SeoMetaWriteState,
  SeoMetaWriteStep,
  SeoMetaWriteStepName,
  SeoPlacementRequest,
  SeoProviders,
  SeoTarget,
  SeoVolumeTier,
  StartSeoMetaWriteRequest,
  UpdateSeoKeywordRequest,
} from './seo-core';

// FAQ (F09-7)
export type {
  BookFaqItem,
  CreateBookFaqItemRequest,
  EditorialFaqItem,
  FaqDropReason,
  FaqItemOrigin,
  FaqItemStatus,
  FaqWrite,
  FaqWriteDrop,
  FaqWriteEstimate,
  FaqWriteState,
  FaqWriteStep,
  FaqWriteStepName,
  ReorderBookFaqRequest,
  UpdateBookFaqItemRequest,
} from './faq';
