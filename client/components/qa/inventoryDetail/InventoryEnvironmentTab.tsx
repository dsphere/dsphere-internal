import React from 'react';
import { QAEnvironment } from '../../../types';
import UiSelect from '../../uicontrols/UiSelect';

interface InventoryEnvironmentTabProps {
    t: (key: string) => string;
    environments: QAEnvironment[];
    selectedEnvironmentId: string;
    saving: boolean;
    onSelectEnvironment: (environmentId: string) => void;
}

const InventoryEnvironmentTab: React.FC<InventoryEnvironmentTabProps> = ({
    t,
    environments,
    selectedEnvironmentId,
    saving,
    onSelectEnvironment
}) => {
    const selectedEnvironment = environments.find((env) => String(env.id) === String(selectedEnvironmentId));

    return (
        <div className="p-5 h-full overflow-auto">
            <div className="max-w-2xl rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
                <div>
                    <div className="text-sm font-semibold text-gray-800">
                        {t('qa.inventory.environment.selectLabel') || 'Environment'}
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                        {t('qa.inventory.environment.selectHint') || 'Select one configured environment for this test inventory.'}
                    </div>
                </div>

                <UiSelect
                    value={selectedEnvironmentId}
                    onChange={(event) => onSelectEnvironment(String(event.target.value || ''))}
                    disabled={saving}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                    <option value="">{t('qa.inventory.environment.selectPlaceholder') || 'Select Environment'}</option>
                    {environments.map((env) => (
                        <option key={env.id} value={env.id}>
                            {env.name}
                        </option>
                    ))}
                </UiSelect>

                {selectedEnvironment ? (
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600 space-y-1">
                        <div><span className="font-medium text-gray-700">{t('qa.environment.table.type') || 'Type'}:</span> {selectedEnvironment.type || '-'}</div>
                        <div><span className="font-medium text-gray-700">{t('qa.environment.table.status') || 'Status'}:</span> {selectedEnvironment.status || '-'}</div>
                        <div><span className="font-medium text-gray-700">{t('qa.environment.table.address') || 'Address'}:</span> {selectedEnvironment.address || '-'}</div>
                    </div>
                ) : null}

            </div>
        </div>
    );
};

export default InventoryEnvironmentTab;
