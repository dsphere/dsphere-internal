import React, { useEffect, useRef } from 'react';
import { Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { fillTemplate } from '../employeeLoanLabels';
import PriceInput from '../../../uicontrols/PriceInput';
import StandardCombox from '../../../uicontrols/StandardCombox';
import CardListActionButton from '../../../uicontrols/CardListActionButton';

export interface EligibleAdvance {
    id: number;
    remainingAmount: number;
    purpose?: string;
    currency?: string;
    status?: string;
    paidAt?: string | null;
}

/** Snapshot from API (joined advance row) for read-only / posted writeoffs when eligible list may omit the advance. */
export interface AllocationAdvanceSnapshot {
    purpose?: string | null;
    currency?: string | null;
    originalAmount?: number | null;
    status?: string | null;
    remainingAmount?: number | null;
    paidAt?: string | null;
}

export interface AllocationLine {
    advanceId: number;
    sequenceOrder: number;
    allocatedAmount: number;
    advance?: AllocationAdvanceSnapshot;
}

interface WriteoffAllocationEditorProps {
    eligible: EligibleAdvance[];
    allocations: AllocationLine[];
    onChange: (next: AllocationLine[]) => void;
    /** Invoice / writeoff total from 发票识别 or 总额 — used as default 分摊金额 (capped by advance remaining). */
    invoiceTotalHint?: number | null;
    disabled?: boolean;
}

const WriteoffAllocationEditor: React.FC<WriteoffAllocationEditorProps> = ({
    eligible,
    allocations,
    onChange,
    invoiceTotalHint = null,
    disabled
}) => {
    const { t } = useLanguage();
    const sorted = [...allocations].sort((a, b) => a.sequenceOrder - b.sequenceOrder);

    const setSeq = (rows: AllocationLine[]) =>
        rows.map((r, i) => ({ ...r, sequenceOrder: i + 1 }));

    const capAllocForAdvance = (advanceId: number, hint: number): number => {
        const adv = eligible.find((e) => e.id === advanceId);
        if (!adv) return hint;
        const rem = Number(adv.remainingAmount);
        if (!Number.isFinite(rem) || rem < 0) return hint;
        return Math.min(hint, rem);
    };

    const updateRow = (index: number, patch: Partial<AllocationLine>) => {
        const next = sorted.map((r, i) => (i === index ? { ...r, ...patch } : r));
        onChange(setSeq(next));
    };

    const removeRow = (index: number) => {
        const next = sorted.filter((_, i) => i !== index);
        onChange(setSeq(next));
    };

    const addRow = () => {
        const first = eligible[0];
        if (!first) return;
        const used = new Set(sorted.map((r) => r.advanceId));
        const pick = eligible.find((e) => !used.has(e.id)) || first;
        const isFirstLine = sorted.length === 0;
        const hint = invoiceTotalHint;
        let defaultAlloc = 0;
        if (isFirstLine && hint != null && Number.isFinite(hint) && hint > 0) {
            defaultAlloc = capAllocForAdvance(pick.id, hint);
        }
        onChange(
            setSeq([
                ...sorted,
                {
                    advanceId: pick.id,
                    sequenceOrder: sorted.length + 1,
                    allocatedAmount: defaultAlloc
                }
            ])
        );
    };

    const prevPositiveHintRef = useRef<number | null>(null);

    useEffect(() => {
        if (allocations.length === 0) {
            prevPositiveHintRef.current = null;
        }
    }, [allocations.length]);

    /** If invoice total appears after the first line was added with 0, fill once (not when user clears amount). */
    useEffect(() => {
        if (disabled) return;
        const hint = invoiceTotalHint;
        const prevStored = prevPositiveHintRef.current;
        if (hint != null && Number.isFinite(hint) && hint > 0) {
            prevPositiveHintRef.current = hint;
        } else {
            prevPositiveHintRef.current = null;
        }
        if (hint == null || !Number.isFinite(hint) || hint <= 0) return;
        const hintJustAppeared =
            prevStored == null || !Number.isFinite(prevStored) || prevStored <= 0;
        if (!hintJustAppeared) return;
        const rows = [...allocations].sort((a, b) => a.sequenceOrder - b.sequenceOrder);
        if (rows.length !== 1) return;
        const row = rows[0];
        if (row.allocatedAmount !== 0) return;
        const cap = capAllocForAdvance(row.advanceId, hint);
        if (cap <= 0) return;
        onChange(setSeq([{ ...row, allocatedAmount: cap }]));
    }, [invoiceTotalHint, disabled, allocations, eligible, onChange]);

    const move = (index: number, dir: -1 | 1) => {
        const j = index + dir;
        if (j < 0 || j >= sorted.length) return;
        const next = [...sorted];
        [next[index], next[j]] = [next[j], next[index]];
        onChange(setSeq(next));
    };

    const advanceOptions = (currentAdvanceId: number) => {
        const ids = new Set(sorted.map((s) => s.advanceId));
        return eligible.filter((e) => e.id === currentAdvanceId || !ids.has(e.id));
    };

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700">{t('employeeLoan.allocation.title')}</span>
                <CardListActionButton
                    variant="secondary"
                    icon={<Plus size={16} />}
                    label={t('employeeLoan.allocation.addLine')}
                    disabled={disabled || eligible.length === 0}
                    onClick={addRow}
                    className="!text-blue-600 hover:!text-blue-800 !border-transparent !bg-transparent !shadow-none !py-1 !px-2"
                />
            </div>
            <p className="text-xs text-gray-500 mt-1">{t('employeeLoan.allocation.subtitle')}</p>
            {sorted.length === 0 && (
                <p className="text-sm text-gray-500">{t('employeeLoan.allocation.emptyHint')}</p>
            )}
            <div className="space-y-2">
                {sorted.map((row, index) => {
                    const adv =
                        eligible.find((e) => e.id === row.advanceId) ||
                        (row.advance
                            ? {
                                  id: row.advanceId,
                                  remainingAmount: Number(row.advance.remainingAmount ?? 0),
                                  purpose: row.advance.purpose ?? undefined,
                                  currency: row.advance.currency ?? undefined,
                                  status: row.advance.status ?? undefined,
                                  paidAt: row.advance.paidAt ?? null
                              }
                            : undefined);
                    return (
                        <div
                            key={`${row.advanceId}-${index}`}
                            className="flex flex-col gap-2 p-3 border border-gray-200 rounded-lg bg-gray-50"
                        >
                            {/*
                              Grid: labels align; controls align; actions column uses pt to line up with inputs (same as label+mb on PriceInput).
                            */}
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:gap-x-3 sm:items-start">
                                <div className="min-w-0 flex flex-col gap-0">
                                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                                        {t('employeeLoan.allocation.advance')}
                                    </label>
                                    {disabled && row.advance ? (
                                        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-800">
                                            <span className="font-medium">#{row.advanceId}</span>
                                            <span className="text-gray-600">
                                                {' '}
                                                — {row.advance.purpose || t('employeeLoan.allocation.advancePurposeFallback')}
                                            </span>
                                            {row.advance.originalAmount != null && Number.isFinite(row.advance.originalAmount) ? (
                                                <span className="ml-2 text-xs text-gray-500">
                                                    ({t('employeeLoan.col.amount')}{' '}
                                                    {Number(row.advance.originalAmount).toFixed(2)}{' '}
                                                    {row.advance.currency || 'CNY'})
                                                </span>
                                            ) : null}
                                        </div>
                                    ) : (
                                        (() => {
                                            const remAbbr = t('employeeLoan.allocation.remainingAbbr');
                                            const opts = advanceOptions(row.advanceId).map((e) => {
                                                const paid =
                                                    e.paidAt && !Number.isNaN(Date.parse(e.paidAt))
                                                        ? new Date(e.paidAt).toLocaleDateString()
                                                        : '';
                                                const paidPart = paid
                                                    ? ` · ${t('employeeLoan.allocation.paidAtAbbr')} ${paid}`
                                                    : '';
                                                return {
                                                    value: String(e.id),
                                                    label: `#${e.id} — ${e.purpose || t('employeeLoan.allocation.advancePurposeFallback')} (${remAbbr} ${Number(e.remainingAmount).toFixed(2)}${paidPart})`
                                                };
                                            });
                                            return (
                                                <StandardCombox
                                                    options={opts}
                                                    value={String(row.advanceId)}
                                                    onChange={(next) => {
                                                        if (typeof next === 'string') {
                                                            const byVal = opts.find((o) => o.value === next);
                                                            if (byVal) {
                                                                updateRow(index, {
                                                                    advanceId: parseInt(byVal.value, 10)
                                                                });
                                                            }
                                                        }
                                                    }}
                                                    placeholder={t('employeeLoan.allocation.selectAdvance')}
                                                    disabled={disabled}
                                                    className="[&_button]:py-2.5 [&_button]:rounded-xl [&_button]:text-base"
                                                />
                                            );
                                        })()
                                    )}
                                </div>
                                <div className="w-full min-w-0 sm:w-44">
                                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                                        {t('employeeLoan.allocation.allocated')}
                                    </label>
                                    <PriceInput
                                        name={`writeoff-alloc-amount-${row.advanceId}-${index}`}
                                        label={undefined}
                                        value={row.allocatedAmount === 0 ? '' : row.allocatedAmount}
                                        onChange={(e) => {
                                            const v = e.target.value;
                                            updateRow(index, {
                                                allocatedAmount: v === '' ? 0 : parseFloat(v)
                                            });
                                        }}
                                        disabled={disabled}
                                        className="[&_input]:text-base"
                                    />
                                </div>
                                <div className="flex shrink-0 items-center justify-end gap-1 sm:justify-start sm:pt-[calc(1.25rem+0.375rem)]">
                                    <CardListActionButton
                                        variant="secondary"
                                        icon={<ChevronUp size={16} />}
                                        label=""
                                        disabled={disabled || index === 0}
                                        onClick={() => move(index, -1)}
                                        aria-label={t('employeeLoan.allocation.moveUp')}
                                        className="!p-2 !min-w-0"
                                    />
                                    <CardListActionButton
                                        variant="secondary"
                                        icon={<ChevronDown size={16} />}
                                        label=""
                                        disabled={disabled || index === sorted.length - 1}
                                        onClick={() => move(index, 1)}
                                        aria-label={t('employeeLoan.allocation.moveDown')}
                                        className="!p-2 !min-w-0"
                                    />
                                    <CardListActionButton
                                        variant="destructive"
                                        icon={<Trash2 size={16} />}
                                        label=""
                                        disabled={disabled}
                                        onClick={() => removeRow(index)}
                                        aria-label={t('employeeLoan.allocation.removeRow')}
                                        className="!p-2 !min-w-0"
                                    />
                                </div>
                            </div>
                            {adv && (
                                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:gap-x-3">
                                    <p className="text-xs text-gray-500 pl-0.5 sm:col-start-1">
                                        {fillTemplate(t, 'employeeLoan.allocation.remainingCap', {
                                            amount: Number(adv.remainingAmount).toFixed(2),
                                            currency: adv.currency || 'CNY'
                                        })}
                                    </p>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default WriteoffAllocationEditor;
