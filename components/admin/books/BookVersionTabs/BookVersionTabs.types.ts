import type { ReactNode } from 'react';

/**
 * Tab type
 */
export type TabType =
  | 'overview'
  | 'rights'
  | 'read'
  | 'listen'
  | 'summary'
  | 'analysis'
  | 'world'
  | 'seo';

/**
 * Interface for single tab
 */
export interface Tab {
  id: TabType;
  label: string;
}

/**
 * BookVersionTabs component props
 */
export interface BookVersionTabsProps {
  /** Current active tab */
  activeTab: TabType;
  /** Callback on tab change */
  onTabChange: (tab: TabType) => void;
  /** Content for Overview tab */
  overviewContent: ReactNode;
  /** Content for Rights tab */
  rightsContent?: ReactNode;
  /** Content for Read tab */
  readContent: ReactNode;
  /** Content for Listen tab */
  listenContent: ReactNode;
  /** Content for Summary tab */
  summaryContent: ReactNode;
  /** Content for Analysis tab (F03-1) */
  analysisContent: ReactNode;
  /** Content for World tab (F08-1) */
  worldContent: ReactNode;
  /** Content for SEO tab (F09-2) */
  seoContent: ReactNode;
}
