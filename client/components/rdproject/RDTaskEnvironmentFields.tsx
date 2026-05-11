import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { RDTask } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import ComboBox, { ComboBoxOption } from '../uicontrols/ComboBox';

interface RDTaskEnvironmentFieldsProps {
    formData: Partial<RDTask>;
    isEditing: boolean;
    setFormDataByUser: React.Dispatch<React.SetStateAction<Partial<RDTask>>>;
    onPersistSelectedEnvironment?: (envAddress: string) => Promise<void>;
    onNavigateToQaEnvironment: () => void;
}

const RDTaskEnvironmentFields: React.FC<RDTaskEnvironmentFieldsProps> = ({
    formData,
    isEditing,
    setFormDataByUser,
    onPersistSelectedEnvironment,
    onNavigateToQaEnvironment
}) => {
    const { t } = useLanguage();
    const [loading, setLoading] = useState(false);
    const [persisting, setPersisting] = useState(false);
    const [environments, setEnvironments] = useState<Array<{ id: string; name: string; type: string; address: string; status: string; description?: string }>>([]);

    useEffect(() => {
        let active = true;
        setLoading(true);
        void api.getQAEnvironments({ page: 1, limit: 200 })
            .then((res) => {
                if (!active) return;
                const rows = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
                setEnvironments(rows.map((row) => ({
                    id: String(row?.id || ''),
                    name: String(row?.name || '').trim(),
                    type: String(row?.type || '').trim(),
                    address: String(row?.address || '').trim(),
                    status: String(row?.status || '').trim(),
                    description: String(row?.description || '').trim(),
                })).filter((row) => row.id && row.address));
            })
            .catch(() => {
                if (!active) return;
                setEnvironments([]);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, []);

    const selectedEnvironmentAddress = String(formData.envServerAddress || '').trim();
    const selectedEnvironment = useMemo(
        () => environments.find((row) => row.address === selectedEnvironmentAddress) || null,
        [environments, selectedEnvironmentAddress]
    );
    const environmentOptions: ComboBoxOption[] = useMemo(
        () => environments.map((row) => ({
            value: row.address,
            label: `${row.name} (${row.status || '-'})`,
            meta: row.type || undefined,
        })),
        [environments]
    );

    const selectEnvironmentByAddress = (address: string) => {
        const normalized = String(address || '').trim();
        const match = environments.find((row) => row.address === normalized) || null;
        setFormDataByUser((prev) => ({
            ...prev,
            envServerAddress: match?.address || '',
            envBackendBranch: '',
            envFrontendBranch: '',
            envExtensionBaseBranch: '',
            envExtensionBizBranch: '',
            envBrowserVersionMac: '',
            envBrowserVersionWindows: '',
            envExtensionBaseVersion: '',
            envExtensionBizVersion: '',
            envUserAccount: '',
            envUserPassword: '',
        }));
        if (onPersistSelectedEnvironment) {
            setPersisting(true);
            void onPersistSelectedEnvironment(match?.address || '')
                .finally(() => setPersisting(false));
        }
    };

    return (
        <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm">
            <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                    <h3 className="text-lg font-semibold text-gray-900">{t('rdtask.drawer.tab.environments')}</h3>
                    <p className="text-xs text-gray-500 mt-1">
                        {t('rdtask.drawer.environment.qaEnvAnnotation') || 'Select a configured QA Environment. Environment details are read-only in RDTask.'}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onNavigateToQaEnvironment}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-100 rounded-lg hover:bg-blue-100 transition-colors"
                >
                    <ExternalLink size={13} />
                    {t('rdtask.drawer.environment.goQaEnvironment') || 'Go to QA Environment'}
                </button>
            </div>

            <div className="space-y-4">
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('rdtask.drawer.environment.selectedEnvironment') || 'Selected Environment'}
                    </label>
                    <ComboBox
                        value={selectedEnvironmentAddress}
                        onChange={selectEnvironmentByAddress}
                        options={environmentOptions}
                        selectedOptionValue={selectedEnvironmentAddress}
                        allowCustom={false}
                        displaySelectedOptionLabel={true}
                        disabled={!isEditing || loading}
                        placeholder={loading
                            ? (t('common.loading') || 'Loading...')
                            : (t('rdtask.drawer.environment.selectEnvironment') || 'Select QA Environment')}
                        className="w-full"
                    />
                    {persisting ? (
                        <p className="mt-1 inline-flex items-center gap-1 text-xs text-gray-500">
                            <Loader2 size={12} className="animate-spin" />
                            {t('common.saving') || 'Saving...'}
                        </p>
                    ) : null}
                    {!isEditing ? (
                        <p className="mt-1 text-xs text-gray-400">
                            {t('rdtask.drawer.environment.readonlyHint') || 'Enable edit mode to change environment selection.'}
                        </p>
                    ) : null}
                </div>

                <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-2">
                    {loading ? (
                        <div className="flex items-center gap-2 text-sm text-gray-500">
                            <Loader2 size={14} className="animate-spin" />
                            {t('common.loading') || 'Loading...'}
                        </div>
                    ) : selectedEnvironment ? (
                        <>
                            <div className="text-sm font-semibold text-gray-900">{selectedEnvironment.name}</div>
                            <div className="text-xs text-gray-600">
                                {(t('rdtask.drawer.environment.type') || 'Type')}: {selectedEnvironment.type || '-'}
                            </div>
                            <div className="text-xs text-gray-600">
                                {(t('rdtask.drawer.environment.status') || 'Status')}: {selectedEnvironment.status || '-'}
                            </div>
                            <div className="text-xs text-gray-600 break-all">
                                {(t('rdtask.drawer.environment.serverAddress') || 'Address')}: {selectedEnvironment.address || '-'}
                            </div>
                            {selectedEnvironment.description ? (
                                <div className="text-xs text-gray-600 whitespace-pre-wrap">
                                    {(t('rdtask.drawer.description') || 'Description')}: {selectedEnvironment.description}
                                </div>
                            ) : null}
                        </>
                    ) : selectedEnvironmentAddress ? (
                        <div className="text-xs text-amber-700">
                            {(t('rdtask.drawer.environment.legacyAddressHint') || 'Current task has a legacy environment address not found in QA Environment list')}: {selectedEnvironmentAddress}
                        </div>
                    ) : (
                        <div className="text-xs text-gray-500">
                            {t('rdtask.drawer.environment.noSelection') || 'No environment selected.'}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default RDTaskEnvironmentFields;
