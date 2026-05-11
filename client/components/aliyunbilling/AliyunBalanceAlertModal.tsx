import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Plus, Trash2, X } from 'lucide-react';
import { MemberSimpleDirectoryMember } from '../../types';
import { resolveAliyunCommodityName } from '../../config/aliyunCommodityCodeMap';

interface AlertRuleRow {
    id: string;
    commodityCode: string;
    threshold: string;
}

interface BalanceAlertConfig {
    recipientUserIds: string[];
    rules: Array<{ commodityCode: string; threshold: number }>;
}

interface AliyunBalanceAlertModalProps {
    isOpen: boolean;
    loading: boolean;
    customerLabel: string;
    credentialLabel: string;
    members: MemberSimpleDirectoryMember[];
    commodityOptions: Array<{ commodityCode: string; count: number }>;
    customCommodityCodeMap?: Record<string, string>;
    initialConfig: BalanceAlertConfig;
    onClose: () => void;
    onSubmit: (payload: BalanceAlertConfig) => Promise<void>;
}

const buildRuleRows = (rules: Array<{ commodityCode: string; threshold: number }> = []): AlertRuleRow[] => {
    if (!Array.isArray(rules) || rules.length === 0) {
        return [{ id: 'rule-0', commodityCode: '', threshold: '' }];
    }
    return rules.map((rule, index) => ({
        id: `rule-${index}-${rule.commodityCode}`,
        commodityCode: String(rule.commodityCode || ''),
        threshold: String(rule.threshold ?? '')
    }));
};

const AliyunBalanceAlertModal: React.FC<AliyunBalanceAlertModalProps> = ({
    isOpen,
    loading,
    customerLabel,
    credentialLabel,
    members,
    commodityOptions,
    customCommodityCodeMap = {},
    initialConfig,
    onClose,
    onSubmit
}) => {
    const [recipientUserIds, setRecipientUserIds] = useState<string[]>([]);
    const [ruleRows, setRuleRows] = useState<AlertRuleRow[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!isOpen) return;
        setRecipientUserIds(Array.isArray(initialConfig?.recipientUserIds) ? initialConfig.recipientUserIds : []);
        setRuleRows(buildRuleRows(initialConfig?.rules));
        setSaving(false);
        setError('');
    }, [initialConfig, isOpen]);

    const selectedMemberNames = useMemo(() => {
        const memberMap = new Map(members.map((item) => [item.id, item.name]));
        return recipientUserIds.map((id) => memberMap.get(id)).filter(Boolean);
    }, [members, recipientUserIds]);

    if (!isOpen) return null;

    const toggleRecipient = (memberId: string) => {
        setRecipientUserIds((prev) => (
            prev.includes(memberId)
                ? prev.filter((item) => item !== memberId)
                : [...prev, memberId]
        ));
    };

    const updateRuleRow = (id: string, key: 'commodityCode' | 'threshold', value: string) => {
        setRuleRows((prev) => prev.map((row) => (row.id === id ? { ...row, [key]: value } : row)));
    };

    const addRuleRow = () => {
        setRuleRows((prev) => [...prev, { id: `rule-${Date.now()}`, commodityCode: '', threshold: '' }]);
    };

    const removeRuleRow = (id: string) => {
        setRuleRows((prev) => {
            const next = prev.filter((row) => row.id !== id);
            return next.length > 0 ? next : [{ id: `rule-${Date.now()}`, commodityCode: '', threshold: '' }];
        });
    };

    const handleSubmit = async () => {
        if (saving) return;

        const normalizedRules = ruleRows
            .map((row) => ({
                commodityCode: String(row.commodityCode || '').trim(),
                threshold: Number.parseFloat(String(row.threshold || '').trim())
            }))
            .filter((row) => row.commodityCode && Number.isFinite(row.threshold) && row.threshold >= 0);

        const seenCodes = new Set<string>();
        for (const row of normalizedRules) {
            if (seenCodes.has(row.commodityCode)) {
                setError(`CommodityCode 重复：${row.commodityCode}`);
                return;
            }
            seenCodes.add(row.commodityCode);
        }

        setError('');
        setSaving(true);
        try {
            await onSubmit({
                recipientUserIds,
                rules: normalizedRules
            });
            onClose();
        } catch (err: any) {
            setError(err?.message || '保存余额告警失败');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
            <div className="w-full max-w-5xl overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
                    <div>
                        <h3 className="text-lg font-bold text-gray-900">余额告警设置</h3>
                        <p className="mt-1 text-sm text-gray-500">
                            按当前客户与凭证，将相同 `CommodityCode` 的剩余量聚合后与阈值比较，达到阈值时向固定成员发送邮件。
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={saving}
                        className="rounded-full p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="max-h-[75vh] overflow-auto px-5 py-4">
                    {loading ? (
                        <div className="flex min-h-[260px] items-center justify-center text-sm text-gray-500">
                            <Loader2 size={18} className="mr-2 animate-spin" />
                            正在加载余额告警配置...
                        </div>
                    ) : (
                        <div className="space-y-6">
                            <div className="rounded-2xl border border-orange-100 bg-orange-50/70 p-4 text-sm text-orange-900">
                                <div><strong>客户：</strong>{customerLabel || '-'}</div>
                                <div className="mt-1"><strong>凭证：</strong>{credentialLabel || '-'}</div>
                            </div>

                            <section>
                                <div className="mb-2 text-sm font-semibold text-gray-900">固定通知成员</div>
                                <div className="mb-3 text-sm text-gray-500">
                                    当前已选 {recipientUserIds.length} 人
                                    {selectedMemberNames.length > 0 ? `：${selectedMemberNames.join('、')}` : ''}
                                </div>
                                <div className="max-h-64 overflow-auto rounded-2xl border border-gray-200 bg-gray-50/70 p-3">
                                    <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                                        {members.map((member) => (
                                            <label
                                                key={member.id}
                                                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 text-sm transition ${
                                                    recipientUserIds.includes(member.id)
                                                        ? 'border-orange-200 bg-white text-orange-900'
                                                        : 'border-transparent bg-white/70 text-gray-700 hover:border-gray-200'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={recipientUserIds.includes(member.id)}
                                                    onChange={() => toggleRecipient(member.id)}
                                                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                                                />
                                                <span className="min-w-0">
                                                    <span className="block font-medium">{member.name}</span>
                                                    <span className="mt-1 block text-xs text-gray-500">
                                                        {[member.team, member.manager].filter(Boolean).join(' / ') || '未分配团队'}
                                                    </span>
                                                </span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            </section>

                            <section>
                                <div className="mb-2 flex items-center justify-between gap-3">
                                    <div>
                                        <div className="text-sm font-semibold text-gray-900">告警规则</div>
                                        <div className="text-sm text-gray-500">同一 CommodityCode 下所有资源包的 `RemainingAmount` 会先聚合，再与阈值比较。</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={addRuleRow}
                                        className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
                                    >
                                        <Plus size={16} />
                                        新增规则
                                    </button>
                                </div>

                                <div className="space-y-3">
                                    {ruleRows.map((row) => (
                                        <div key={row.id} className="grid gap-3 rounded-2xl border border-gray-200 p-3 md:grid-cols-[1.6fr_1fr_auto]">
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">CommodityCode</label>
                                                <input
                                                    list="aliyun-balance-alert-commodity-options"
                                                    value={row.commodityCode}
                                                    onChange={(e) => updateRuleRow(row.id, 'commodityCode', e.target.value)}
                                                    placeholder="例如：dmbag"
                                                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none transition focus:border-orange-300 focus:ring-2 focus:ring-orange-100"
                                                />
                                                {row.commodityCode && (
                                                    <div className="mt-1 text-xs text-gray-500">
                                                        {resolveAliyunCommodityName(row.commodityCode, { customMap: customCommodityCodeMap })}
                                                    </div>
                                                )}
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">阈值</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={row.threshold}
                                                    onChange={(e) => updateRuleRow(row.id, 'threshold', e.target.value)}
                                                    placeholder="例如：100"
                                                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none transition focus:border-orange-300 focus:ring-2 focus:ring-orange-100"
                                                />
                                            </div>
                                            <div className="flex items-end">
                                                <button
                                                    type="button"
                                                    onClick={() => removeRuleRow(row.id)}
                                                    className="inline-flex h-10 items-center justify-center rounded-lg border border-red-100 px-3 text-red-600 transition hover:bg-red-50"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <datalist id="aliyun-balance-alert-commodity-options">
                                    {commodityOptions.map((item) => (
                                        <option key={item.commodityCode} value={item.commodityCode}>
                                            {resolveAliyunCommodityName(item.commodityCode, { customMap: customCommodityCodeMap })} ({item.count})
                                        </option>
                                    ))}
                                </datalist>
                            </section>

                            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                                <div className="flex items-start gap-2">
                                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                                    <div>
                                        当聚合剩余量从“高于阈值”进入“低于或等于阈值”时，系统会发一次邮件；如果后续恢复到阈值以上，再次跌破时会重新告警。
                                    </div>
                                </div>
                            </div>

                            {error && (
                                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                                    {error}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-gray-100 px-5 py-4">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={saving}
                        className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        取消
                    </button>
                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={saving || loading}
                        className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {saving && <Loader2 size={16} className="animate-spin" />}
                        保存告警
                    </button>
                </div>
            </div>
        </div>
    );
};

export default AliyunBalanceAlertModal;

