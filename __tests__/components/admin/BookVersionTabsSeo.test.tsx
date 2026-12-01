import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BookVersionTabs } from '@/components/admin/books/BookVersionTabs';
import { LINKABLE_VERSION_TABS } from '@/components/admin/books/BookVersionTabs/versionTab.constants';
import type { TabType } from '@/components/admin/books/BookVersionTabs';

/** F09-2: вкладка «SEO» подключена к карточке версии — пункт навигации, своё содержимое, адрес. */

const renderTabs = (activeTab: TabType, onTabChange = vi.fn()) =>
  render(
    <BookVersionTabs
      activeTab={activeTab}
      onTabChange={onTabChange}
      overviewContent={<p>overview here</p>}
      readContent={<p>read here</p>}
      listenContent={<p>listen here</p>}
      summaryContent={<p>summary here</p>}
      analysisContent={<p>analysis here</p>}
      worldContent={<p>world here</p>}
      seoContent={<p>seo here</p>}
    />
  );

describe('BookVersionTabs: the «SEO» tab', () => {
  it('names the tab in the navigation and opens it on a click', () => {
    const onTabChange = vi.fn();
    renderTabs('overview', onTabChange);
    fireEvent.click(screen.getByRole('button', { name: 'SEO' }));
    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenCalledWith('seo');
  });

  it('shows its own content, not another tab', () => {
    renderTabs('seo');
    expect(screen.getByText('seo here')).toBeTruthy();
    expect(screen.queryByText('overview here')).toBeNull();
    expect(screen.queryByText('world here')).toBeNull();
  });

  it('opens by the address parameter, like Summary, Analysis and World', () => {
    expect(LINKABLE_VERSION_TABS).toContain('seo');
  });
});
