import React from 'react';
import { ClipboardList, FileText, GitBranch, Link2, Ticket as TicketIcon, Workflow } from 'lucide-react';

type ActiveTab = 'details' | 'testSteps' | 'workflow' | 'linkedRequirements' | 'linkedRdTasks' | 'linkedTickets';

type TestCaseTabStripProps = {
    activeTab: ActiveTab;
    onTabChange: (tab: ActiveTab) => void;
    testStepsCount: number;
    workflowCount: number;
    linkedRequirementsCount: number;
    linkedRdTasksCount: number;
    linkedTicketsCount: number;
    t: (key: string) => string;
};

const TestCaseTabStrip: React.FC<TestCaseTabStripProps> = ({
    activeTab,
    onTabChange,
    testStepsCount,
    workflowCount,
    linkedRequirementsCount,
    linkedRdTasksCount,
    linkedTicketsCount,
    t
}) => (
    <div className="border-b border-gray-200 bg-white px-5">
        <div className="flex gap-6 overflow-x-auto">
            <button type="button" onClick={() => onTabChange('details')} className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTab === 'details' ? 'border-sky-600 text-sky-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}>
                <div className="flex items-center gap-2"><FileText size={16} />{t('qa.tab.details')}</div>
            </button>
            <button type="button" onClick={() => onTabChange('testSteps')} className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTab === 'testSteps' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}>
                <div className="flex items-center gap-2"><ClipboardList size={16} />{t('qa.field.testSteps')}<span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 text-xs rounded-full">{testStepsCount}</span></div>
            </button>
            <button type="button" onClick={() => onTabChange('workflow')} className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTab === 'workflow' ? 'border-violet-600 text-violet-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}>
                <div className="flex items-center gap-2"><Workflow size={16} />{t('qa.tab.workflow') || 'Workflow'}<span className="px-1.5 py-0.5 bg-violet-100 text-violet-700 text-xs rounded-full">{workflowCount}</span></div>
            </button>
            <button type="button" onClick={() => onTabChange('linkedRequirements')} className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTab === 'linkedRequirements' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}>
                <div className="flex items-center gap-2"><Link2 size={16} />{t('qa.tab.linkedRequirements')}<span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 text-xs rounded-full">{linkedRequirementsCount}</span></div>
            </button>
            <button type="button" onClick={() => onTabChange('linkedRdTasks')} className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTab === 'linkedRdTasks' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}>
                <div className="flex items-center gap-2"><GitBranch size={16} />{t('qa.tab.linkedRdTasks')}<span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 text-xs rounded-full">{linkedRdTasksCount}</span></div>
            </button>
            <button type="button" onClick={() => onTabChange('linkedTickets')} className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTab === 'linkedTickets' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}>
                <div className="flex items-center gap-2"><TicketIcon size={16} />{t('qa.tab.linkedTickets')}<span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-700 text-xs rounded-full">{linkedTicketsCount}</span></div>
            </button>
        </div>
    </div>
);

export default TestCaseTabStrip;

