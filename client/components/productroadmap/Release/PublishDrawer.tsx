import React, { useState, useEffect } from 'react';
import { Rocket, Loader2, FileText } from 'lucide-react';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { ProductIteration, SalesMember } from '../../../types';
import DatePicker from '../../uicontrols/DatePicker';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface PublishDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    iteration: ProductIteration;
    iterationId: string;
    onPublishComplete: () => void;
}

const PublishDrawer: React.FC<PublishDrawerProps> = ({
    isOpen,
    onClose,
    iteration,
    iterationId,
    onPublishComplete,
}) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { showNotification } = useNotification();
    const [isSaving, setIsSaving] = useState(false);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [existingReleaseId, setExistingReleaseId] = useState<string | null>(null);

    const [formData, setFormData] = useState({
        version: '',
        release_date: new Date().toISOString().split('T')[0],
        release_notes: '',
        manager_id: null as number | string | null,
        bugfixOnly: false,
    });
    const [versionError, setVersionError] = useState('');

    useEffect(() => {
        if (!isOpen) return;
        let mounted = true;

        const init = async () => {
            try {
                const [allReleases, memberRows] = await Promise.all([
                    api.getReleaseHistory(),
                    api.getMembers(),
                ]);
                if (!mounted) return;
                setMembers(memberRows || []);

                const linked = allReleases.find((r: any) => r.iteration_id === iterationId);
                if (linked) {
                    setExistingReleaseId(linked.id);
                    setFormData({
                        version: linked.version || (iteration as any).version || '',
                        release_date: linked.release_date
                            ? new Date(linked.release_date).toISOString().split('T')[0]
                            : new Date().toISOString().split('T')[0],
                        release_notes: linked.release_notes || '',
                        manager_id: linked.manager_id || null,
                        bugfixOnly: !!iteration.bugfixOnly,
                    });
                } else {
                    setExistingReleaseId(null);
                    setFormData({
                        version: (iteration as any).version || '',
                        release_date: new Date().toISOString().split('T')[0],
                        release_notes: '',
                        manager_id: null,
                        bugfixOnly: !!iteration.bugfixOnly,
                    });
                }
                setVersionError('');
            } catch (e) {
                console.error('Failed to init publish drawer:', e);
            }
        };
        init();
        return () => { mounted = false; };
    }, [isOpen, iterationId, iteration]);

    const handlePublish = async () => {
        if (!formData.version.trim()) {
            showNotification(t('iteration.publish.versionRequired') || '版本号为必填项', 'error');
            return;
        }
        if (formData.version.trim() && !/^\d+\.\d+\.\d+$/.test(formData.version.trim())) {
            setVersionError(t('iteration.form.versionFormatError'));
            showNotification(t('iteration.form.versionFormatError'), 'error');
            return;
        }
        setVersionError('');
        setIsSaving(true);
        try {
            const releasePayload = {
                iteration_id: iterationId,
                product_name: iteration.name || '',
                product_line_id: iteration.productLineIds?.[0] ?? null,
                version: formData.version,
                release_date: formData.release_date,
                release_notes: formData.release_notes,
                manager_id: formData.manager_id,
                status: 'released',
                /** 迭代发布不自动发上线邮件；用户可在迭代/发布记录中手动「发送通知」 */
                skip_notification: true,
            };

            if (existingReleaseId) {
                await api.updateReleaseHistory(existingReleaseId, releasePayload);
            } else {
                await api.createReleaseHistory(releasePayload);
            }

            await api.updateIteration({
                ...iteration,
                version: formData.version.trim(),
                bugfixOnly: formData.bugfixOnly,
                // 原逻辑（待部署）：发布后进入 PendingRelease，再触发部署
                // status: 'PendingRelease',
                // 中文文案：Published→「已部署」、Released→「已发布」；产品语义上发布后展示「已发布」用 Released
                status: 'Released',
            });

            showNotification(t('iteration.publish.success') || '发布成功', 'success');
            onPublishComplete();
        } catch (e) {
            console.error('Publish failed:', e);
            showNotification(t('iteration.status.changeFailed') || '发布失败', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    if (!isOpen) return null;

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('iteration.publish.title') || '发布迭代'}
            subtitle={iteration.name}
            widthClass="MiddleDrawerWidth"
            headerGradientClass="bg-gradient-to-r from-green-600 to-green-700"
            headerIcon={<Rocket size={22} />}
            footer={
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-sm font-medium"
                    >
                        {t('rdproject.drawer.cancel') || '取消'}
                    </button>
                    <button
                        type="button"
                        onClick={handlePublish}
                        disabled={isSaving}
                        className="px-5 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
                    >
                        {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Rocket size={16} />}
                        {t('iteration.action.publish') || '发布'}
                    </button>
                </>
            }
        >
                <div className="space-y-6">
                    {/* Iteration summary (read-only) */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                            <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                <FileText size={14} />
                            </span>
                            <span>{tt('iteration.detail.basicInfo', 'Basic Info')}</span>
                        </h3>
                        <div className="grid grid-cols-2 gap-3 text-sm">
                            <div>
                                <span className="text-gray-500">{t('iteration.form.name')}:</span>
                                <span className="ml-2 text-gray-900">{iteration.name}</span>
                            </div>
                            <div>
                                <span className="text-gray-500">{t('iteration.form.startDate')}:</span>
                                <span className="ml-2 text-gray-900">{iteration.startDate ? new Date(iteration.startDate).toLocaleDateString() : '-'}</span>
                            </div>
                            <div>
                                <span className="text-gray-500">{t('iteration.form.endDate')}:</span>
                                <span className="ml-2 text-gray-900">{iteration.endDate ? new Date(iteration.endDate).toLocaleDateString() : '-'}</span>
                            </div>
                        </div>
                    </div>

                    {/* Editable release fields */}
                    <div className="space-y-5">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1.5">
                                {t('iteration.publish.version') || '版本号'} <span className="text-red-500">*</span>
                            </label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={formData.version}
                                    onChange={(e) => {
                                        const v = e.target.value;
                                        setFormData((prev) => ({ ...prev, version: v }));
                                        if (v && !/^\d+\.\d+\.\d+$/.test(v)) {
                                            setVersionError(t('iteration.form.versionFormatError'));
                                        } else {
                                            setVersionError('');
                                        }
                                    }}
                                    placeholder="e.g. 2.4.0"
                                    className={`flex-1 min-w-0 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 font-mono ${versionError ? 'border-red-300' : 'border-gray-300'}`}
                                />
                                <button
                                    type="button"
                                    disabled={!iteration.productLineIds || iteration.productLineIds.length === 0}
                                    onClick={async () => {
                                        try {
                                            const plIds = iteration.productLineIds || [];
                                            const res = await api.suggestIterationVersion(plIds, formData.bugfixOnly);
                                            setFormData((prev) => ({ ...prev, version: res.suggestedVersion }));
                                            setVersionError('');
                                        } catch (err) {
                                            console.error('Failed to suggest version', err);
                                        }
                                    }}
                                    className="px-3 py-2 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg hover:bg-green-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                                >
                                    {t('iteration.form.versionSuggest')}
                                </button>
                            </div>
                            <div className="flex items-center gap-4 mt-2">
                                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={formData.bugfixOnly}
                                        onChange={(e) =>
                                            setFormData((prev) => ({ ...prev, bugfixOnly: e.target.checked }))
                                        }
                                        className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                                    />
                                    {t('iteration.form.bugfixOnly')}
                                </label>
                                {versionError ? <span className="text-xs text-red-500">{versionError}</span> : null}
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1.5">
                                {t('iteration.publish.releaseDate') || '发布日期'}
                            </label>
                            <DatePicker
                                value={formData.release_date}
                                onChange={(val) => setFormData(prev => ({ ...prev, release_date: val }))}
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1.5">
                                {t('iteration.publish.manager') || '发布负责人'}
                            </label>
                            <MemberSingleSelect
                                members={members}
                                selectedId={formData.manager_id}
                                onChange={(id) => setFormData(prev => ({ ...prev, manager_id: id }))}
                                placeholder={t('rdproject.drawer.selectManager')}
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1.5">
                                {t('iteration.publish.releaseNotes') || '发布说明'}
                            </label>
                            <RichTextEditor
                                value={formData.release_notes}
                                onChange={(val) => setFormData(prev => ({ ...prev, release_notes: val }))}
                                placeholder={t('iteration.publish.releaseNotes')}
                            />
                        </div>
                    </div>
                </div>
        </StandardDrawer>
    );
};

export default PublishDrawer;
