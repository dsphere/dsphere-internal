import React from 'react';

export const STANDARD_MAIN_PAGE_STYLES = {
  page: 'space-y-6 animate-fade-in',
  titleSection: 'flex flex-col md:flex-row md:items-center justify-between gap-4',
  titleWrap: '',
  title: 'text-2xl font-bold text-gray-800 flex items-center gap-2',
  subtitle: 'text-gray-500 text-sm mt-1',
  topRightTabs: 'flex items-center',
  middleStandardCardList: 'bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col relative'
} as const;

interface StandardMainPageProps {
  pageIcon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  topRightTabSelector?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  middleClassName?: string;
}

const StandardMainPage: React.FC<StandardMainPageProps> = ({
  pageIcon,
  title,
  subtitle,
  topRightTabSelector,
  children,
  className,
  middleClassName
}) => (
  <div className={`${STANDARD_MAIN_PAGE_STYLES.page} ${className || ''}`.trim()}>
    <div className={STANDARD_MAIN_PAGE_STYLES.titleSection}>
      <div className={STANDARD_MAIN_PAGE_STYLES.titleWrap}>
        <h1 className={STANDARD_MAIN_PAGE_STYLES.title}>
          {pageIcon}
          {title}
        </h1>
        {subtitle ? <p className={STANDARD_MAIN_PAGE_STYLES.subtitle}>{subtitle}</p> : null}
      </div>
      {topRightTabSelector ? (
        <div className={STANDARD_MAIN_PAGE_STYLES.topRightTabs}>
          {topRightTabSelector}
        </div>
      ) : null}
    </div>

    <div className={middleClassName || STANDARD_MAIN_PAGE_STYLES.middleStandardCardList}>
      {children}
    </div>
  </div>
);

export default StandardMainPage;
