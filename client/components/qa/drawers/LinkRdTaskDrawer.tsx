import React from 'react';
import { RDTask } from '../../../types';
import StandardDrawer from '../../uicontrols/StandardDrawer';

type LinkRdTaskDrawerProps = {
    isOpen: boolean;
    onClose: () => void;
    t: (key: string) => string;
    rdTasks: RDTask[];
    selectedIds: string[];
    onToggleId: (id: string, checked: boolean) => void;
    getStatusBadgeClass: (status?: string | null) => string;
    onConfirm: () => void;
};

const LinkRdTaskDrawer: React.FC<LinkRdTaskDrawerProps> = ({
    isOpen,
    onClose,
    t,
    rdTasks,
    selectedIds,
    onToggleId,
    getStatusBadgeClass,
    onConfirm
}) => {
    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.action.linkRdTask')}
            widthClass="MiddleDrawerWidth"
            footer={(
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        {t('common.add')}
                    </button>
                </>
            )}
        >
            <div className="space-y-4">
                    <div className="max-h-[520px] overflow-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                        {rdTasks.map((task) => (
                            <label key={task.id} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={selectedIds.includes(task.id)}
                                    onChange={(e) => onToggleId(task.id, e.target.checked)}
                                />
                                <span className="font-medium text-gray-800">{task.title}</span>
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getStatusBadgeClass(task.status)}`}>
                                    {task.status || '-'}
                                </span>
                            </label>
                        ))}
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default LinkRdTaskDrawer;

