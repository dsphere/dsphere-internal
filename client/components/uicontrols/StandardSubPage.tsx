import React from 'react';
import { ArrowLeft } from 'lucide-react';

export const STANDARD_SUB_PAGE_STYLES = {
  container: 'bg-white shadow-md overflow-hidden min-h-[600px] flex flex-col relative animate-fade-in [scrollbar-gutter:stable]',
  header: 'relative z-20 p-5 border-b border-gray-100 flex min-w-0 items-center justify-between gap-4 bg-white',
  headerLeft: 'flex items-center gap-4 min-w-0 flex-1',
  backButton: 'relative z-30 pointer-events-auto shrink-0 p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500',
  title: 'text-xl font-bold text-gray-800 flex items-center gap-2 truncate',
  headerActions: 'flex flex-wrap items-center justify-end gap-3 shrink-0',
  bodyWrap: 'flex-1 flex flex-col min-h-[500px] bg-white',
  tabsRow: 'flex border-b border-gray-200 px-2 overflow-x-auto',
  bodyContent: 'p-6 flex-1 bg-gray-50/50'
} as const;

interface StandardSubPageProps {
  title: React.ReactNode;
  headerMeta?: React.ReactNode;
  headerActions?: React.ReactNode;
  postTabsContent?: React.ReactNode;
  tabs?: React.ReactNode;
  children: React.ReactNode;
  onBack?: () => void;
  className?: string;
  contentClassName?: string;
  backButtonAriaLabel?: string;
}

const StandardSubPage: React.FC<StandardSubPageProps> = ({
  title,
  headerMeta,
  headerActions,
  postTabsContent,
  tabs,
  children,
  onBack,
  className,
  contentClassName,
  backButtonAriaLabel
}) => (
  <div className={`${STANDARD_SUB_PAGE_STYLES.container} ${className || ''}`.trim()}>
    <div className={STANDARD_SUB_PAGE_STYLES.header}>
      <div className={STANDARD_SUB_PAGE_STYLES.headerLeft}>
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label={backButtonAriaLabel || 'Back'}
            className={STANDARD_SUB_PAGE_STYLES.backButton}
          >
            <ArrowLeft size={20} />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className={STANDARD_SUB_PAGE_STYLES.title}>{title}</h2>
          {headerMeta}
        </div>
      </div>
      {headerActions ? <div className={STANDARD_SUB_PAGE_STYLES.headerActions}>{headerActions}</div> : null}
    </div>

    <div className={STANDARD_SUB_PAGE_STYLES.bodyWrap}>
      {tabs ? <div className={STANDARD_SUB_PAGE_STYLES.tabsRow}>{tabs}</div> : null}
      {postTabsContent ? <div>{postTabsContent}</div> : null}
      <div className={contentClassName || STANDARD_SUB_PAGE_STYLES.bodyContent}>
        {children}
      </div>
    </div>
  </div>
);

export default StandardSubPage;
