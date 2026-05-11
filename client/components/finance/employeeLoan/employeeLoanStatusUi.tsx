import React from 'react';
import { CheckCircle, Clock, Edit, XCircle } from 'lucide-react';

export const employeeLoanStatusBadgeClass = (status: string) => {
    const base = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border';
    switch (status) {
        case 'draft':
            return `${base} bg-gray-100 text-gray-700 border-gray-200`;
        case 'pending_approval':
            return `${base} bg-amber-50 text-amber-800 border-amber-200`;
        case 'approved_pending_payment':
            return `${base} bg-blue-50 text-blue-800 border-blue-200`;
        case 'paid':
            return `${base} bg-green-50 text-green-800 border-green-200`;
        case 'rejected':
            return `${base} bg-red-50 text-red-800 border-red-200`;
        case 'closed':
            return `${base} bg-slate-100 text-slate-700 border-slate-200`;
        case 'approved':
            return `${base} bg-green-50 text-green-800 border-green-200`;
        default:
            return `${base} bg-gray-100 text-gray-700`;
    }
};

export const employeeLoanStatusIcon = (status: string) => {
    switch (status) {
        case 'draft':
            return <Edit size={12} />;
        case 'pending_approval':
        case 'approved_pending_payment':
            return <Clock size={12} />;
        case 'paid':
        case 'closed':
        case 'approved':
            return <CheckCircle size={12} />;
        case 'rejected':
            return <XCircle size={12} />;
        default:
            return <Clock size={12} />;
    }
};
