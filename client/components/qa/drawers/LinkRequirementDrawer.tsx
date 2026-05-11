import React from 'react';
import { ProductLine, ProductRequirement } from '../../../types';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import ProductRequirementMultiSelect from '../../uicontrols/ProductRequirementMultiSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';

type LinkRequirementDrawerProps = {
    isOpen: boolean;
    onClose: () => void;
    t: (key: string) => string;
    productLines: ProductLine[];
    selectedLinkProductLineIds: string[];
    onSelectProductLine: (id: string | null) => void;
    requirements: ProductRequirement[];
    selectedRequirementIds: string[];
    onChangeRequirementIds: (ids: string[]) => void;
    onConfirm: () => void;
};

const LinkRequirementDrawer: React.FC<LinkRequirementDrawerProps> = ({
    isOpen,
    onClose,
    t,
    productLines,
    selectedLinkProductLineIds,
    onSelectProductLine,
    requirements,
    selectedRequirementIds,
    onChangeRequirementIds,
    onConfirm
}) => {
    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.action.linkRequirement')}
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
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productLine')}</label>
                        <ProductLineMultiSelect
                            productLines={productLines}
                            selectedIds={selectedLinkProductLineIds}
                            onChange={(ids) => onSelectProductLine(ids[0] || null)}
                            showLabel={false}
                            selectionMode="single"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productRequirement')}</label>
                        <ProductRequirementMultiSelect
                            requirements={requirements}
                            selectedIds={selectedRequirementIds}
                            onChange={onChangeRequirementIds}
                            productLineIds={selectedLinkProductLineIds}
                            label=""
                            placeholder={t('qa.field.productRequirement')}
                        />
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default LinkRequirementDrawer;

