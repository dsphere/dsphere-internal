import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ProductIteration, Customer, ProductLine } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { Save, Target, Trash2 } from 'lucide-react';
import type { Member } from '../uicontrols/MemberMultiSelect';
import { api } from '../../services/api';
import StandardDrawer from '../uicontrols/StandardDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import IterationEditForm, {
    type IterationFormData,
    iterationToFormData,
    getEmptyIterationFormData,
    type IterationEditFormSubmitHandle
} from '../productroadmap/Iteration/IterationEditForm';

interface IterationDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    iteration: ProductIteration | null;
    customers: Customer[];
    onSave: (data: Partial<ProductIteration>) => Promise<void>;
    onDelete?: (id: string) => Promise<void>;
}

const IterationDrawer: React.FC<IterationDrawerProps> = ({
    isOpen,
    onClose,
    iteration,
    customers,
    onSave,
    onDelete
}) => {
    const { t } = useLanguage();
    const [isDeleting, setIsDeleting] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [members, setMembers] = useState<Member[]>([]);
    const [formData, setFormData] = useState<IterationFormData>(getEmptyIterationFormData());
    const initialProductLineIdsRef = useRef<string[]>([]);
    const formSubmitRef = useRef<IterationEditFormSubmitHandle>(null);
    const [formMeta, setFormMeta] = useState({ isSaving: false, canSubmit: false });
    /** 打开编辑后由 getIterationById 拉取的最新迭代（用于关联客户回显与 extra 条目标签） */
    const [loadedIteration, setLoadedIteration] = useState<ProductIteration | null>(null);

    const iterationSnapshot = loadedIteration || iteration;

    const extraCustomersForSelect = useMemo(() => {
        if (!iterationSnapshot?.customerIds?.length) return [];
        const dir = new Set(customers.map((c) => String(c.id)));
        const ids = iterationSnapshot.customerIds || [];
        const names = iterationSnapshot.customerNames || [];
        const out: Array<{ id: string; companyName: string }> = [];
        ids.forEach((id, i) => {
            const sid = String(id);
            if (!dir.has(sid)) {
                const label =
                    names[i] != null && String(names[i]).trim() ? String(names[i]).trim() : sid;
                out.push({ id: sid, companyName: label });
            }
        });
        return out;
    }, [iterationSnapshot, customers]);

    useEffect(() => {
        if (!isOpen) {
            setLoadedIteration(null);
            return;
        }
        loadProductLines();
        loadMembers();
        if (!iteration) {
            setFormData(getEmptyIterationFormData());
            setLoadedIteration(null);
            initialProductLineIdsRef.current = [];
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const fresh = await api.getIterationById(iteration.id);
                if (!cancelled && fresh) {
                    setLoadedIteration(fresh);
                    setFormData(iterationToFormData(fresh));
                    initialProductLineIdsRef.current = Array.isArray(fresh.productLineIds) ? [...fresh.productLineIds] : [];
                }
            } catch {
                if (!cancelled) {
                    setLoadedIteration(iteration);
                    setFormData(iterationToFormData(iteration));
                    initialProductLineIdsRef.current = Array.isArray(iteration.productLineIds) ? [...iteration.productLineIds] : [];
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [isOpen, iteration]);

    const loadProductLines = async () => {
        try {
            const data = await api.getProductLines();
            setProductLines(data);
        } catch (error) {
            console.error('Failed to load product lines', error);
        }
    };

    const loadMembers = async () => {
        try {
            const data = await api.getMemberSimpleDirectory();
            setMembers(
                (data || []).map((m) => ({
                    id: m.id,
                    name: m.name || String(m.id),
                    avatarUrl: m.avatarUrl ?? undefined,
                    teamName: m.team ?? undefined
                }))
            );
        } catch (error) {
            console.error('Failed to load members', error);
            setMembers([]);
        }
    };

    const handleDelete = async () => {
        if (!iteration?.id || !onDelete) return;
        setIsDeleting(true);
        try {
            await onDelete(iteration.id);
            setShowDeleteConfirm(false);
            onClose();
        } catch (error) {
            console.error('Failed to delete iteration', error);
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <div className="iteration-drawer">
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                widthClass="max-w-2xl w-full"
                title={iteration ? t('iteration.drawer.title.edit') : t('iteration.drawer.title.new')}
                subtitle={iteration ? t('iteration.drawer.subtitle.edit') : t('iteration.drawer.subtitle.new')}
                headerIcon={<Target size={22} />}
                footerDeleteAction={
                    iteration && onDelete
                        ? {
                              id: 'delete',
                              label: t('common.delete'),
                              onClick: () => setShowDeleteConfirm(true),
                              icon: <Trash2 size={16} />,
                              disabled: formMeta.isSaving || isDeleting,
                              variant: 'danger'
                          }
                        : undefined
                }
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel'),
                        onClick: onClose,
                        disabled: formMeta.isSaving,
                        variant: 'secondary'
                    },
                    {
                        id: 'save',
                        label: formMeta.isSaving ? t('common.saving') : iteration ? t('iteration.action.update') : t('iteration.action.create'),
                        onClick: () => {
                            void formSubmitRef.current?.submit();
                        },
                        icon: <Save size={16} />,
                        disabled: formMeta.isSaving || !formMeta.canSubmit,
                        variant: 'primary'
                    }
                ]}
            >
                {isOpen ? (
                    <IterationEditForm
                        ref={formSubmitRef}
                        formData={formData}
                        setFormData={setFormData}
                        customers={customers}
                        productLines={productLines}
                        members={members}
                        initialProductLineIdsRef={initialProductLineIdsRef}
                        extraCustomersForSelect={extraCustomersForSelect}
                        isExistingIteration={!!iteration}
                        onSave={onSave}
                        onSaveSuccess={onClose}
                        layout="drawer"
                        omitFormTag
                        onMetaChange={setFormMeta}
                    />
                ) : null}
            </StandardDrawer>
            <ConfirmDialog
                isOpen={showDeleteConfirm}
                title={t('iteration.delete.title') || 'Delete Iteration'}
                message={t('iteration.delete.confirm') || 'Are you sure you want to delete this iteration? This action cannot be undone.'}
                onConfirm={handleDelete}
                onCancel={() => setShowDeleteConfirm(false)}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />
        </div>
    );
};

export default IterationDrawer;
