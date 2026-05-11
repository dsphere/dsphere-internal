import React from 'react';
import { ProductRequirement } from '../../../../types';
import LinkedEntityListSection from '../../shared/LinkedEntityListSection';

type TestCaseLinkedRequirementsTabProps = {
    requirements: ProductRequirement[];
    isReadonly: boolean;
    getStatusBadgeClass: (status?: string | null) => string;
    onOpenRequirement: (id: string) => void;
    onRemoveRequirement: (id: string) => void;
    t: (key: string) => string;
};

const TestCaseLinkedRequirementsTab: React.FC<TestCaseLinkedRequirementsTabProps> = ({
    requirements,
    isReadonly,
    getStatusBadgeClass,
    onOpenRequirement,
    onRemoveRequirement,
    t
}) => (
    <div className="test-case-linked-requirements-tab">
    <LinkedEntityListSection
        items={requirements.map((req) => ({ id: req.id, title: req.title, status: req.status }))}
        isReadonly={isReadonly}
        emptyText={t('qa.case.empty')}
        deleteText={t('common.delete')}
        getStatusBadgeClass={getStatusBadgeClass}
        onOpenItem={onOpenRequirement}
        onRemoveItem={onRemoveRequirement}
    />
    </div>
);

export default TestCaseLinkedRequirementsTab;
