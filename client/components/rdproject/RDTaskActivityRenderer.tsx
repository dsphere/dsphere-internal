import React from 'react';
import { useLanguage } from '../../contexts/useLanguage';

interface ActivityChange {
    field: string;
    before: string | string[];
    after: string | string[];
}

interface ActivityPayload {
    __activity__: true;
    changes: ActivityChange[];
}

/**
 * Try to parse follow-up content as structured activity JSON.
 * Returns the payload if valid, otherwise null (caller should fall back to HTML rendering).
 *
 * Follow-up rows may store raw JSON, or the same JSON wrapped in HTML (e.g. rich-text `<p>{...}</p>`).
 * Some APIs/DB paths double-encode activity as a JSON string (outer quotes), so unwrap one or more string layers.
 * Parsing must run on HTML-stripped text first; otherwise the UI falls back to showing the raw JSON string.
 */
const isActivityPayload = (parsed: unknown): parsed is ActivityPayload =>
    Boolean(
        parsed &&
            typeof parsed === 'object' &&
            !Array.isArray(parsed) &&
            (parsed as Record<string, unknown>).__activity__ === true &&
            Array.isArray((parsed as Record<string, unknown>).changes),
    );

export function parseActivityContent(content: unknown): ActivityPayload | null {
    if (content == null || content === '') return null;
    if (typeof content === 'object' && content !== null && !Array.isArray(content)) {
        const o = content as Record<string, unknown>;
        if (o.__activity__ === true && Array.isArray(o.changes)) return content as ActivityPayload;
        return null;
    }
    if (typeof content !== 'string') return null;

    const tryParse = (s: string, depth = 0): ActivityPayload | null => {
        if (depth > 4) return null;
        const t = s.trim();
        if (!t) return null;
        if (t.startsWith('{')) {
            try {
                const parsed = JSON.parse(t) as unknown;
                if (isActivityPayload(parsed)) return parsed;
            } catch {
                /* not JSON */
            }
            return null;
        }
        if (t.startsWith('"')) {
            try {
                const inner = JSON.parse(t) as unknown;
                if (typeof inner === 'string') return tryParse(inner, depth + 1);
            } catch {
                /* not a JSON string literal */
            }
        }
        return null;
    };

    const stripped = content.replace(/<[^>]+>/g, '').trim();
    return tryParse(stripped) ?? tryParse(content);
}

const STATUS_KEY_MAP: Record<string, string> = {
    // New statuses
    'New': 'rdtask.drawer.status.new',
    'InProgress': 'rdtask.drawer.status.inProgress',
    'ReadyForTest': 'rdtask.drawer.status.readyForTest',
    'Testing': 'rdtask.drawer.status.testing',
    'TestFailed': 'rdtask.drawer.status.testFailed',
    'Test Failed': 'rdtask.drawer.status.testFailed',
    'Closed': 'rdtask.drawer.status.closed',
    'Rejected': 'rdtask.drawer.status.rejected',
    'Suspended': 'rdtask.drawer.status.suspended',
    // Legacy statuses (for historical activity records)
    'Under PRD': 'rdtask.drawer.status.underPrd',
    'Done PRD': 'rdtask.drawer.status.donePrd',
    'Developing': 'rdtask.drawer.status.developing',
    'Developed': 'rdtask.drawer.status.developed',
    'Ready for Testing': 'rdtask.drawer.status.readyForTesting',
    'Tested': 'rdtask.drawer.status.tested',
    'On Hold': 'rdtask.drawer.status.onHold',
    'Online': 'rdtask.drawer.status.online',
    'Deployed': 'rdtask.drawer.status.deployed',
};

const PRIORITY_KEY_MAP: Record<string, string> = {
    'Low': 'rdtask.drawer.priority.low',
    'Medium': 'rdtask.drawer.priority.medium',
    'High': 'rdtask.drawer.priority.high',
    'Critical': 'rdtask.drawer.priority.critical',
};

const TRANSLATABLE_VALUE_FIELDS: Record<string, Record<string, string>> = {
    status: STATUS_KEY_MAP,
    priority: PRIORITY_KEY_MAP,
};

export function translateValue(t: (key: string) => string, field: string, value: string): string {
    const map = TRANSLATABLE_VALUE_FIELDS[field];
    if (map && map[value]) {
        const translated = t(map[value]);
        if (translated !== map[value]) return translated;
    }
    return value;
}

function formatValue(t: (key: string) => string, field: string, value: string | string[]): string {
    if (Array.isArray(value)) return value.join(', ');
    if (field === 'envUserPassword') return t('rdtask.activity.updated');
    return translateValue(t, field, value);
}

interface RDTaskActivityRendererProps {
    activity: ActivityPayload;
}

const RDTaskActivityRenderer: React.FC<RDTaskActivityRendererProps> = ({ activity }) => {
    const { t } = useLanguage();

    return (
        <div className="text-sm text-gray-700 space-y-1">
            <p className="font-semibold text-gray-800">{t('rdtask.activity.header')}</p>
            <ul className="list-disc pl-4 space-y-0.5">
                {activity.changes.map((change, idx) => {
                    const fieldLabel = t(`rdtask.activity.field.${change.field}`) || change.field;
                    const before = formatValue(t, change.field, change.before);
                    const after = formatValue(t, change.field, change.after);

                    if (change.field === 'envUserPassword') {
                        return (
                            <li key={idx}>
                                <span className="text-gray-600">{fieldLabel}</span>
                                <span className="text-gray-400 mx-1">:</span>
                                <span className="text-amber-600">{t('rdtask.activity.updated')}</span>
                            </li>
                        );
                    }

                    return (
                        <li key={idx}>
                            <span className="text-gray-600">{fieldLabel}</span>
                            <span className="text-gray-400 mx-1">:</span>
                            <span className="line-through text-gray-400">{before || '-'}</span>
                            <span className="mx-1 text-gray-400">→</span>
                            <span className="text-gray-900 font-medium">{after || '-'}</span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};

export default RDTaskActivityRenderer;
