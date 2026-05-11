import React, { useState, useLayoutEffect, useMemo, useCallback } from 'react';
import type { SystemRole } from '../../types';
import { Save, Shield, Trash2, FileText, LayoutGrid } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import ConfirmDialog, { CONFIRM_DIALOG_OVERLAY_CLASSNAME } from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import RolePermissionEditor from './RolePermissionEditor';
import { LOGGED_IN_USER_ROLE_NAME, isRoleProtectedFromDelete } from '../../constants/permissions';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import { mergeRoleEditorPermissionKeys } from '../../utils/rolePermissionArrays';
import { formatRoleDisplayLabel } from '../../utils/formatRoleDisplayLabel';

interface RoleDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    role: Partial<SystemRole> | null;
    isCreating: boolean;
    onSave: (role: Partial<SystemRole>) => void;
    onDelete?: (id: string) => void;
    /** All loaded roles – used to compute LoggedInUser inherited permissions for non-LoggedInUser roles. */
    allRoles?: SystemRole[];
}

function permSnapshot(perms: string[]): string {
    return JSON.stringify([...(perms || [])].sort());
}

type DrawerTab = 'general' | 'access';

const ROLE_DRAWER_WIDTH_CLASS =
    'w-full max-w-[min(95vw,1600px)] md:w-[80vw] md:min-w-[800px]';

const RoleDrawer: React.FC<RoleDrawerProps> = ({ isOpen, onClose, role, isCreating, onSave, onDelete, allRoles }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const canEditPermissions = hasApiPermission(user, 'MEMBERS', 'EDIT');

    /** System roles whose `name` must not be edited in the drawer (implicit baseline only). */
    const isProtectedRoleName = useMemo(
        () => !isCreating && isRoleProtectedFromDelete(role?.name),
        [isCreating, role?.name]
    );
    const inheritedPermissions = useMemo(() => {
        if (role?.name === LOGGED_IN_USER_ROLE_NAME) return undefined;
        const liuRole = allRoles?.find((r) => r.name === LOGGED_IN_USER_ROLE_NAME);
        if (!liuRole) return undefined;
        const keys = mergeRoleEditorPermissionKeys(liuRole);
        return keys.length > 0 ? keys : undefined;
    }, [allRoles, role?.name]);

    const [editForm, setEditForm] = useState<Partial<SystemRole>>({});
    const [permissionDraft, setPermissionDraft] = useState<string[]>([]);
    const [baseline, setBaseline] = useState({ name: '', displayName: '', description: '', permSnap: '' });
    const [showCloseDialog, setShowCloseDialog] = useState(false);
    const [activeDrawerTab, setActiveDrawerTab] = useState<DrawerTab>('general');

    useLayoutEffect(() => {
        if (!isOpen) return;
        const name = isCreating ? '' : (role?.name ?? '').trim();
        const displayName = isCreating ? '' : (role?.display_name ?? '').trim();
        const description = isCreating ? '' : (role?.description ?? '');
        const perms = isCreating ? [] : mergeRoleEditorPermissionKeys(role);
        setEditForm({
            id: role?.id,
            name: isCreating ? '' : role?.name ?? '',
            display_name: isCreating ? '' : role?.display_name ?? '',
            description: isCreating ? '' : role?.description ?? '',
        });
        setPermissionDraft(perms);
        setBaseline({
            name,
            displayName,
            description,
            permSnap: permSnapshot(perms),
        });
        setActiveDrawerTab('general');
    }, [role, isOpen, isCreating]);

    const isDirty = useMemo(
        () =>
            (editForm.name ?? '').trim() !== baseline.name ||
            (editForm.display_name ?? '').trim() !== baseline.displayName ||
            (editForm.description ?? '') !== baseline.description ||
            permSnapshot(permissionDraft) !== baseline.permSnap,
        [editForm.name, editForm.display_name, editForm.description, permissionDraft, baseline],
    );

    const handleChange = (field: keyof SystemRole, value: unknown) => {
        setEditForm((prev) => ({ ...prev, [field]: value }));
    };

    const handleAttemptClose = useCallback(() => {
        if (isDirty) {
            setShowCloseDialog(true);
        } else {
            onClose();
        }
    }, [isDirty, onClose]);

    const handleForceClose = useCallback(() => {
        setShowCloseDialog(false);
        onClose();
    }, [onClose]);

    const handleSave = useCallback(() => {
        onSave({
            ...editForm,
            name: editForm.name?.trim(),
            display_name: (editForm.display_name ?? '').trim() || null,
            description: editForm.description,
            permissions: permissionDraft,
        });
    }, [editForm, permissionDraft, onSave]);

    const headerTabItems = useMemo(
        () => [
            {
                id: 'general',
                label: t('role.drawer.tabGeneral'),
                icon: <FileText size={16} aria-hidden />,
                isActive: activeDrawerTab === 'general',
                onClick: () => setActiveDrawerTab('general'),
            },
            {
                id: 'access',
                label: t('role.drawer.tabAccess'),
                icon: <LayoutGrid size={16} aria-hidden />,
                isActive: activeDrawerTab === 'access',
                onClick: () => setActiveDrawerTab('access'),
            },
        ],
        [t, activeDrawerTab],
    );

    const footerDeleteAction = useMemo(() => {
        if (isCreating || !onDelete || !role?.id) return undefined;
        return {
            id: 'delete-role',
            label: t('common.delete'),
            icon: <Trash2 size={16} />,
            onClick: () => onDelete(role.id as string),
            variant: 'danger' as const,
        };
    }, [isCreating, onDelete, role?.id, t]);

    const footerRightActions = useMemo(
        () => [
            {
                id: 'cancel',
                label: t('common.cancel'),
                onClick: handleAttemptClose,
                variant: 'secondary' as const,
            },
            {
                id: 'save',
                label: t('common.save'),
                icon: <Save size={18} />,
                onClick: handleSave,
                disabled: !isDirty,
                variant: 'primary' as const,
            },
        ],
        [t, isDirty, handleAttemptClose, handleSave],
    );

    const drawerTitle = useMemo(() => {
        if (isCreating) return t('role.drawer.title.add');
        const label = formatRoleDisplayLabel({
            name: (editForm.name ?? role?.name ?? '').trim(),
            display_name: editForm.display_name ?? role?.display_name,
        });
        if (label) return t('role.drawer.title.editNamed').replace('{name}', label);
        return t('role.drawer.title.edit');
    }, [isCreating, editForm.name, editForm.display_name, role?.name, role?.display_name, t]);

    if (!isOpen) return null;

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={handleAttemptClose}
                title={drawerTitle}
                widthClass={ROLE_DRAWER_WIDTH_CLASS}
                headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Shield size={20} /></div>}
                zIndexClass="z-[70]"
                headerTabItems={headerTabItems}
                footerDeleteAction={footerDeleteAction}
                footerRightActions={footerRightActions}
            >
                <div
                    className={
                        activeDrawerTab === 'general'
                            ? 'min-h-0 space-y-4'
                            : 'flex h-[calc(100dvh-240px)] min-h-[360px] flex-col gap-4'
                    }
                >
                    {activeDrawerTab === 'general' && (
                        <>
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
                                    {t('role.drawer.details')}
                                </h3>
                                <div className="space-y-4">
                                    <div>
                                        <label className="text-xs font-medium text-gray-500">
                                            {isProtectedRoleName ? t('role.drawer.systemRoleName') : t('role.drawer.roleName')}
                                        </label>
                                        <input
                                            type="text"
                                            value={editForm.name || ''}
                                            onChange={(e) => handleChange('name', e.target.value)}
                                            readOnly={isProtectedRoleName}
                                            disabled={isProtectedRoleName}
                                            className={`mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none ${isProtectedRoleName ? 'bg-gray-100 cursor-not-allowed text-gray-600' : ''}`}
                                            placeholder={t('member.placeholder.jobTitle')}
                                        />
                                        {isProtectedRoleName ? (
                                            <p className="text-xs text-gray-500 mt-1">{t('role.drawer.loggedInUserNameHint')}</p>
                                        ) : null}
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-500">
                                            {t('role.drawer.roleDisplayName')}
                                        </label>
                                        <input
                                            type="text"
                                            value={editForm.display_name ?? ''}
                                            onChange={(e) => handleChange('display_name', e.target.value)}
                                            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={t('role.drawer.roleDisplayNamePlaceholder')}
                                            maxLength={100}
                                            autoComplete="off"
                                        />
                                        <p className="text-xs text-gray-500 mt-1">{t('role.drawer.roleDisplayNameHint')}</p>
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-500">
                                            {t('role.drawer.description')}
                                        </label>
                                        <textarea
                                            value={editForm.description || ''}
                                            onChange={(e) => handleChange('description', e.target.value)}
                                            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none h-24"
                                            placeholder={t('role.drawer.descriptionPlaceholder')}
                                        />
                                    </div>
                                </div>
                            </div>
                        </>
                    )}

                    {activeDrawerTab !== 'general' && (
                        <div className="flex min-h-0 flex-1 flex-col gap-4">
                            {!canEditPermissions && (
                                <div className="shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                                    {t('role.permissionsPage.readOnlyHint')}
                                </div>
                            )}
                            <div className="flex min-h-0 flex-1 flex-col">
                                <RolePermissionEditor
                                    section="access"
                                    permissions={permissionDraft}
                                    onChange={setPermissionDraft}
                                    disabled={!canEditPermissions}
                                    fillAccessSplitHeight
                                    inheritedPermissions={inheritedPermissions}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </StandardDrawer>

            <ConfirmDialog
                isOpen={showCloseDialog}
                title={t('dialog.discard.title')}
                message={t('dialog.discard.message')}
                confirmText={t('dialog.discard.confirm')}
                onConfirm={handleForceClose}
                onCancel={() => setShowCloseDialog(false)}
                variant="warning"
                overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
            />
        </>
    );
};

export default RoleDrawer;
