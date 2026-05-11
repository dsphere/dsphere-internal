
import React from 'react';
import TabSelector, { TabOption } from './TabSelector';

interface PageLayoutProps {
    title: string;
    subtitle?: string;
    /** Rendered inline after the title (e.g. metadata badge). */
    titleExtra?: React.ReactNode;
    icon?: React.ReactNode;
    tabs?: TabOption[];
    activeTab?: string;
    onTabChange?: (id: string) => void;
    children: React.ReactNode;
    headerAction?: React.ReactNode; // Extra action button in header if needed
    className?: string; // For adding custom classes to the container
}

const PageLayout: React.FC<PageLayoutProps> = ({
    title,
    subtitle,
    titleExtra,
    icon,
    tabs,
    activeTab,
    onTabChange,
    children,
    headerAction,
    className = ''
}) => {
    return (
        <div className={`space-y-6 animate-fade-in ${className}`}>
            {/* Header Area */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800 flex flex-wrap items-center gap-x-3 gap-y-2">
                        {icon && <span className="text-blue-600 shrink-0">{icon}</span>}
                        <span className="min-w-0">{title}</span>
                        {titleExtra}
                    </h1>
                    {subtitle && <p className="text-gray-500 text-sm mt-1">{subtitle}</p>}
                </div>

                <div className="flex items-center gap-3 justify-end">
                    {headerAction}
                    {tabs && activeTab && onTabChange && (
                        <TabSelector
                            tabs={tabs}
                            activeTab={activeTab}
                            onTabChange={onTabChange}
                        />
                    )}
                </div>
            </div>

            {/* Main Content Area */}
            <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col relative">
                {children}
            </div>
        </div>
    );
};

export default PageLayout;
