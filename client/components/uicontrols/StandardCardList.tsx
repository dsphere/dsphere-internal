import React from 'react';
import { Search, X } from 'lucide-react';

export type StandardCardListAccent = 'indigo' | 'purple';

export interface StandardCardListTab {
  id: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
  accent?: StandardCardListAccent;
}

interface StandardCardListProps {
  title: React.ReactNode;
  subtitle?: string;
  titleIcon?: React.ReactNode;
  hideTitleBlock?: boolean;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  onSearchClear?: () => void;
  headerActions?: React.ReactNode;
  tabs?: StandardCardListTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  tabsActions?: React.ReactNode;
  filterBar?: React.ReactNode;
  filterBarClassName?: string;
  /** 标题渐变区内、主标题行下方（如快速筛选 Chip），与客户列表工具栏第二行类似 */
  titleSectionBelowHeader?: React.ReactNode;
  children: React.ReactNode;
}

export const STANDARD_CARD_LIST_STYLES = {
  /** min-w-0: flex/grid children can shrink so inner overflow-x handles wide tables (no duplicate page scrollbar). */
  container: 'bg-white rounded-xl shadow-md flex flex-col min-w-0 w-full max-w-full h-full animate-fade-in',
  titleSection: 'shrink-0 p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50 rounded-t-xl',
  headerRow: 'flex flex-col md:flex-row gap-4 justify-between items-start md:items-center',
  title: 'text-xl font-bold text-gray-800 flex items-center gap-2',
  subtitle: 'text-sm text-gray-600 mt-1',
  searchBoxWrap: 'relative w-full md:w-80',
  searchBoxInput: 'w-full pl-10 pr-10 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500',
  headerActionButtonPrimary: 'flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap',
  headerActionButtonSecondary: 'flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors font-medium whitespace-nowrap',
  toolbarIconLabelButton: 'inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium whitespace-nowrap',
  tabsWrap: 'border-b border-gray-200 bg-white px-5',
  tabsRow: 'flex gap-6',
  tabBase: 'py-3 px-1 border-b-2 font-medium text-sm transition-colors',
  tabInactive: 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
  filterBarWrap: 'border-b border-gray-200 bg-white px-5 py-3',
  filterBarRow: 'flex flex-wrap items-center gap-2',
  listWrapper: 'min-w-0 overflow-x-auto flex-1',
  listTable: 'w-full text-left border-collapse table-fixed',
  listHeadRow: 'bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200',
  listHeadCell: 'px-6 py-4 font-medium',
  listRow: 'h-[76px] hover:bg-indigo-50/30 transition-colors cursor-pointer group',
  listCell: 'px-6 py-4',
  filterButton: 'filter-button p-1 rounded hover:bg-gray-200 transition-colors',
  sortButton: 'p-1 rounded hover:bg-gray-200 transition-colors',
  filterDropdown: 'filter-dropdown absolute top-full left-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-[100]',
  hoverActionLabelButton: 'inline-flex whitespace-nowrap items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors'
} as const;

const getTabActiveClass = (accent: StandardCardListAccent) =>
  accent === 'purple' ? 'border-purple-600 text-purple-600' : 'border-indigo-600 text-indigo-600';

const getTabCountClass = (accent: StandardCardListAccent) =>
  accent === 'purple' ? 'bg-purple-100 text-purple-700' : 'bg-indigo-100 text-indigo-700';

const StandardCardList: React.FC<StandardCardListProps> = ({
  title,
  subtitle,
  titleIcon,
  hideTitleBlock = false,
  searchPlaceholder,
  searchValue,
  onSearchChange,
  onSearchClear,
  headerActions,
  tabs = [],
  activeTab,
  onTabChange,
  tabsActions,
  filterBar,
  filterBarClassName,
  titleSectionBelowHeader,
  children
}) => (
  <div className={STANDARD_CARD_LIST_STYLES.container}>
    <div className={STANDARD_CARD_LIST_STYLES.titleSection}>
      <div className={STANDARD_CARD_LIST_STYLES.headerRow}>
        {!hideTitleBlock ? (
          <div>
            <h2 className={STANDARD_CARD_LIST_STYLES.title}>
              {titleIcon}
              {title}
            </h2>
            {subtitle ? <p className={STANDARD_CARD_LIST_STYLES.subtitle}>{subtitle}</p> : null}
          </div>
        ) : (
          <div />
        )}
        <div className="flex items-center gap-3 w-full md:w-auto">
          {onSearchChange ? (
            <div className={STANDARD_CARD_LIST_STYLES.searchBoxWrap}>
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
              <input
                type="text"
                placeholder={searchPlaceholder}
                className={STANDARD_CARD_LIST_STYLES.searchBoxInput}
                value={searchValue || ''}
                onChange={(e) => onSearchChange(e.target.value)}
              />
              {searchValue && onSearchClear ? (
                <button
                  type="button"
                  onClick={onSearchClear}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>
          ) : null}
          {headerActions}
        </div>
      </div>
      {titleSectionBelowHeader ? (
        <div className="mt-4 -mx-5 -mb-5 px-5 py-3 border-t border-gray-200 bg-white">
          {titleSectionBelowHeader}
        </div>
      ) : null}
    </div>

    {tabs.length > 0 || tabsActions ? (
      <div className={STANDARD_CARD_LIST_STYLES.tabsWrap}>
        <div className="flex items-center justify-between gap-3">
          <div className={STANDARD_CARD_LIST_STYLES.tabsRow}>
            {tabs.map((tab) => {
              const accent = tab.accent || 'indigo';
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange?.(tab.id)}
                  className={`${STANDARD_CARD_LIST_STYLES.tabBase} ${isActive ? getTabActiveClass(accent) : STANDARD_CARD_LIST_STYLES.tabInactive}`}
                >
                  <div className="flex items-center gap-2">
                    {tab.icon}
                    {tab.label}
                    {typeof tab.count === 'number' ? (
                      <span className={`px-1.5 py-0.5 text-xs rounded-full ${getTabCountClass(accent)}`}>
                        {tab.count}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
          {tabsActions ? (
            <div className="flex items-center py-2">
              {tabsActions}
            </div>
          ) : null}
        </div>
      </div>
    ) : null}

    {filterBar ? (
      <div className={`${STANDARD_CARD_LIST_STYLES.filterBarWrap} ${filterBarClassName || ''}`}>
        <div className={STANDARD_CARD_LIST_STYLES.filterBarRow}>
          {filterBar}
        </div>
      </div>
    ) : null}

    <div className="flex-1 min-h-0 overflow-auto">
      {children}
    </div>
  </div>
);

export default StandardCardList;
