import React from 'react';

export type AssertionSummaryState = {
    assertionSummary?: {
        total: number;
        passed: number;
        failed: number;
        skipped: number;
        requiredFailures: number;
    } | null;
    assertionReport?: {
        rules?: Array<{
            id: string;
            status: 'passed' | 'failed' | 'skipped';
            required: boolean;
            message: string;
        }>;
    } | null;
};

export const renderAssertionSummary = (relayState?: AssertionSummaryState) => {
    const summary = relayState?.assertionSummary;
    if (!summary) return null;
    const failedMessages = (relayState?.assertionReport?.rules || [])
        .filter((rule) => rule.status === 'failed')
        .map((rule) => String(rule.message || '').trim())
        .filter(Boolean)
        .slice(0, 2);
    return (
        <div className="mt-1 text-xs text-gray-500">
            <div>
                Assertions: {summary.passed || 0}/{summary.total || 0} passed
            </div>
            {failedMessages.length > 0 ? (
                <div className="text-red-600">
                    Failed: {failedMessages.join(' | ')}
                </div>
            ) : null}
        </div>
    );
};
