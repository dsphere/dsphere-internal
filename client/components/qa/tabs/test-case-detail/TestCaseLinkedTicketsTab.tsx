import React from 'react';
import { Ticket } from '../../../../types';
import LinkedEntityListSection from '../../shared/LinkedEntityListSection';

type TestCaseLinkedTicketsTabProps = {
    tickets: Ticket[];
    isReadonly: boolean;
    getStatusBadgeClass: (status?: string | null) => string;
    onOpenTicket: (id: string) => void;
    onRemoveTicket: (id: string) => void;
    t: (key: string) => string;
};

const TestCaseLinkedTicketsTab: React.FC<TestCaseLinkedTicketsTabProps> = ({
    tickets,
    isReadonly,
    getStatusBadgeClass,
    onOpenTicket,
    onRemoveTicket,
    t
}) => (
    <div className="test-case-linked-tickets-tab">
    <LinkedEntityListSection
        items={tickets.map((ticket) => ({ id: ticket.id, title: ticket.title, status: ticket.status }))}
        isReadonly={isReadonly}
        emptyText={t('qa.case.empty')}
        deleteText={t('common.delete')}
        getStatusBadgeClass={getStatusBadgeClass}
        onOpenItem={onOpenTicket}
        onRemoveItem={onRemoveTicket}
    />
    </div>
);

export default TestCaseLinkedTicketsTab;
