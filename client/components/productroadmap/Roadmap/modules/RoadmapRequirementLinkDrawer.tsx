import React, { useMemo, useState } from 'react';
import { Link2 } from 'lucide-react';
import { ProductRequirement } from '../../../../types';
import { useLanguage } from '../../../../contexts/useLanguage';
import StandardDrawer from '../../../uicontrols/StandardDrawer';

interface RoadmapRequirementLinkDrawerProps {
    isOpen: boolean;
    requirements: ProductRequirement[];
    linkedRequirementIds: string[];
    linkingRequirement: boolean;
    onClose: () => void;
    onConfirmLink: (requirementIds: string[]) => Promise<void>;
    onConfirmUnlink: (requirementIds: string[]) => Promise<void>;
}

const RoadmapRequirementLinkDrawer: React.FC<RoadmapRequirementLinkDrawerProps> = ({
    isOpen,
    requirements,
    linkedRequirementIds,
    linkingRequirement,
    onClose,
    onConfirmLink,
    onConfirmUnlink
}) => {
    const { t } = useLanguage();
    const [selectedRequirementIds, setSelectedRequirementIds] = useState<string[]>([]);

    const availableRequirements = useMemo(
        () => requirements.filter(req => req.status !== 'Cancelled'),
        [requirements]
    );
    const linkedSet = useMemo(() => new Set(linkedRequirementIds || []), [linkedRequirementIds]);

    const selectedLinkedIds = useMemo(
        () => selectedRequirementIds.filter((id) => linkedSet.has(id)),
        [selectedRequirementIds, linkedSet]
    );
    const selectedUnlinkedIds = useMemo(
        () => selectedRequirementIds.filter((id) => !linkedSet.has(id)),
        [selectedRequirementIds, linkedSet]
    );

    if (!isOpen) return null;

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('roadmap.drawer.linkRequirement')}
            widthClass="w-full md:w-[600px]"
            zIndexClass="z-[80]"
            headerGradientClass="bg-gradient-to-r from-indigo-600 to-indigo-700"
            headerIcon={<Link2 size={20} />}
            footer={
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={selectedLinkedIds.length === 0 || linkingRequirement}
                        onClick={async () => {
                            await onConfirmUnlink(selectedLinkedIds);
                            setSelectedRequirementIds([]);
                            onClose();
                        }}
                        className="px-4 py-2 text-sm bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-50"
                    >
                        {linkingRequirement
                            ? t('common.loading')
                            : `${t('roadmap.common.unlink')} (${selectedLinkedIds.length})`}
                    </button>
                    <button
                        type="button"
                        disabled={selectedUnlinkedIds.length === 0 || linkingRequirement}
                        onClick={async () => {
                            await onConfirmLink(selectedUnlinkedIds);
                            setSelectedRequirementIds([]);
                            onClose();
                        }}
                        className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                    >
                        {linkingRequirement
                            ? t('common.loading')
                            : `${t('roadmap.drawer.linkRequirement')} (${selectedUnlinkedIds.length})`}
                    </button>
                </>
            }
        >
                <div className="space-y-3">
                    <p className="text-xs text-gray-500">
                        {t('roadmap.drawer.selectRequirement')}
                    </p>
                    <div className="border border-gray-200 rounded-lg max-h-[420px] overflow-y-auto divide-y divide-gray-100">
                        {availableRequirements.map((req) => {
                            const checked = selectedRequirementIds.includes(req.id);
                            const isLinked = linkedSet.has(req.id);
                            return (
                                <label key={req.id} className="flex items-start gap-3 p-3 hover:bg-gray-50 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        className="mt-0.5"
                                        checked={checked}
                                        onChange={(e) => {
                                            if (e.target.checked) {
                                                setSelectedRequirementIds((prev) => [...prev, req.id]);
                                            } else {
                                                setSelectedRequirementIds((prev) => prev.filter((id) => id !== req.id));
                                            }
                                        }}
                                    />
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium text-gray-800 truncate">{req.title}</div>
                                        <div className="text-xs text-gray-500 mt-1">
                                            {isLinked
                                                ? t('roadmap.drawer.requirementAlreadyLinked')
                                                : t('roadmap.drawer.linkRequirement')}
                                        </div>
                                    </div>
                                </label>
                            );
                        })}
                        {availableRequirements.length === 0 && (
                            <div className="p-4 text-sm text-gray-500 text-center">
                                {t('requirement.noRequirements')}
                            </div>
                        )}
                    </div>
                </div>
        </StandardDrawer>
    );
};

export default RoadmapRequirementLinkDrawer;
