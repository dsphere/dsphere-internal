import React from 'react';
import { RDTask } from '../../../../types';
import LinkedEntityListSection from '../../shared/LinkedEntityListSection';

type TestCaseLinkedRdTasksTabProps = {
    rdTasks: RDTask[];
    isReadonly: boolean;
    getStatusBadgeClass: (status?: string | null) => string;
    onOpenRdTask: (id: string) => void;
    onRemoveRdTask: (id: string) => void;
    t: (key: string) => string;
};

const TestCaseLinkedRdTasksTab: React.FC<TestCaseLinkedRdTasksTabProps> = ({
    rdTasks,
    isReadonly,
    getStatusBadgeClass,
    onOpenRdTask,
    onRemoveRdTask,
    t
}) => (
    <div className="test-case-linked-rd-tasks-tab">
    <LinkedEntityListSection
        items={rdTasks.map((task) => ({ id: task.id, title: task.title, status: task.status }))}
        isReadonly={isReadonly}
        emptyText={t('qa.case.empty')}
        deleteText={t('common.delete')}
        getStatusBadgeClass={getStatusBadgeClass}
        onOpenItem={onOpenRdTask}
        onRemoveItem={onRemoveRdTask}
    />
    </div>
);

export default TestCaseLinkedRdTasksTab;
