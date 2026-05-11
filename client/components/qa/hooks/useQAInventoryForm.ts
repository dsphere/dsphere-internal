import { useMemo, useState } from 'react';
import { QAInventory } from '../../../types';

const INITIAL_INVENTORY_FORM: Partial<QAInventory> = {
    title: '',
    productLineId: null,
    startDate: null,
    endDate: null,
    iteration: '',
    status: 'Draft',
    assignedTo: null,
    assignedToName: null,
    involvedMemberIds: [],
    involvedMemberNames: []
};

export const useQAInventoryForm = () => {
    const [inventoryForm, setInventoryForm] = useState<Partial<QAInventory>>(INITIAL_INVENTORY_FORM);
    const [inventoryInvolvedMemberIds, setInventoryInvolvedMemberIds] = useState<(string | number)[]>([]);

    const resetInventoryForm = () => {
        setInventoryForm(INITIAL_INVENTORY_FORM);
        setInventoryInvolvedMemberIds([]);
    };

    const selectedInventoryProductLineIds = useMemo(
        () => (inventoryForm.productLineId ? [String(inventoryForm.productLineId)] : []),
        [inventoryForm.productLineId]
    );

    return {
        inventoryForm,
        setInventoryForm,
        inventoryInvolvedMemberIds,
        setInventoryInvolvedMemberIds,
        resetInventoryForm,
        selectedInventoryProductLineIds
    };
};
