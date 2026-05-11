import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, ChevronLeft, Save, Loader2 } from 'lucide-react';
import type { SystemRole } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import PageLayout from '../uicontrols/PageLayout';
import ComboBox, { ComboBoxOption } from '../uicontrols/ComboBox';
import PlainTextInput from '../uicontrols/PlainTextInput';
import RolePermissionEditor from './RolePermissionEditor';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { LOGGED_IN_USER_ROLE_NAME, isRoleProtectedFromDelete } from '../../constants/permissions';
import { mergeRoleEditorPermissionKeys } from '../../utils/rolePermissionArrays';
import { formatRoleDisplayLabel } from '../../utils/formatRoleDisplayLabel';

function sortedRoleList(list: SystemRole[]): SystemRole[] {
    const li = LOGGED_IN_USER_ROLE_NAME;
    return [...list].sort((a, b) => {
        if (a.name === li) return -1;
        if (b.name === li) return 1;
        return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
    });
}

function permSnapshot(perms: string[]): string {
    return JSON.stringify([...(perms || [])].sort());
}

const RolePermissionsPage: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const { user, refreshUser } = useAuth();
    const navigate = useNavigate();
    const canEditPermissions = hasApiPermission(user, 'MEMBERS', 'EDIT');

    const [roles, setRoles] = useState<SystemRole[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedRoleId, setSelectedRoleId] = useState<string>('');
    const [permissionDraft, setPermissionDraft] = useState<string[]>([]);
    const [baselineSnapshot, setBaselineSnapshot] = useState<string>('');
    const [saving, setSaving] = useState(false);
    const [showDiscardDialog, setShowDiscardDialog] = useState(false);
    /** When set, confirm applies switching to this role id. When null and `navigateAfterDiscard`, confirm navigates back. */
    const [discardSwitchToRoleId, setDiscardSwitchToRoleId] = useState<string | null>(null);
    const [navigateAfterDiscard, setNavigateAfterDiscard] = useState(false);
    const [roleComboInput, setRoleComboInput] = useState('');
    const [roleNameDraft, setRoleNameDraft] = useState('');
    const [displayNameDraft, setDisplayNameDraft] = useState('');

    const applyRoleSelection = useCallback((id: string, roleList: SystemRole[]) => {
        const r = roleList.find((x) => String(x.id) === id);
        if (!r) return;
        const perms = mergeRoleEditorPermissionKeys(r);
        setSelectedRoleId(id);
        setPermissionDraft(perms);
        setBaselineSnapshot(permSnapshot(perms));
        const nm = r.name ?? '';
        setRoleComboInput(formatRoleDisplayLabel(r));
        setRoleNameDraft(nm);
        setDisplayNameDraft((r.display_name ?? '').trim());
    }, []);

    const loadRolesAndReselect = useCallback(
        async (keepRoleId?: string) => {
            const data = await api.getRoles();
            const sorted = sortedRoleList(data);
            setRoles(sorted);
            const id = keepRoleId && sorted.some((r) => String(r.id) === keepRoleId)
                ? keepRoleId
                : sorted.length > 0
                  ? String(sorted[0].id)
                  : '';
            if (id) {
                applyRoleSelection(id, sorted);
            } else {
                setSelectedRoleId('');
                setPermissionDraft([]);
                setBaselineSnapshot(permSnapshot([]));
            }
        },
        [applyRoleSelection],
    );

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        void api
            .getRoles()
            .then((data) => {
                if (cancelled) return;
                const sorted = sortedRoleList(data);
                setRoles(sorted);
                if (sorted.length > 0) {
                    const firstId = String(sorted[0].id);
                    applyRoleSelection(firstId, sorted);
                }
            })
            .catch(() => {
                if (!cancelled) showNotification(t('role.message.loadFailed'), 'error');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [applyRoleSelection, showNotification, t]);

    const selectedRole = useMemo(
        () => roles.find((r) => String(r.id) === selectedRoleId) ?? null,
        [roles, selectedRoleId],
    );

    const roleComboOptions: ComboBoxOption[] = useMemo(
        () => roles.map((r) => ({ value: String(r.id), label: formatRoleDisplayLabel(r) })),
        [roles],
    );

    const isProtectedRoleName = useMemo(
        () => isRoleProtectedFromDelete(selectedRole?.name),
        [selectedRole?.name],
    );

    const inheritedPermissions = useMemo(() => {
        if (selectedRole?.name === LOGGED_IN_USER_ROLE_NAME) return undefined;
        const liuRole = roles.find((r) => r.name === LOGGED_IN_USER_ROLE_NAME);
        if (!liuRole) return undefined;
        const keys = mergeRoleEditorPermissionKeys(liuRole);
        return keys.length > 0 ? keys : undefined;
    }, [roles, selectedRole?.name]);

    const isDirty = useMemo(() => {
        const permDirty = permSnapshot(permissionDraft) !== baselineSnapshot;
        const nameDirty =
            !isProtectedRoleName &&
            roleNameDraft.trim() !== (selectedRole?.name ?? '').trim();
        const displayDirty =
            displayNameDraft.trim() !== (selectedRole?.display_name ?? '').trim();
        return permDirty || nameDirty || displayDirty;
    }, [
        permissionDraft,
        baselineSnapshot,
        isProtectedRoleName,
        roleNameDraft,
        selectedRole?.name,
        displayNameDraft,
        selectedRole?.display_name,
    ]);

    const requestSelectRole = (nextId: string) => {
        if (nextId === selectedRoleId) return;
        if (isDirty) {
            setDiscardSwitchToRoleId(nextId);
            setNavigateAfterDiscard(false);
            setShowDiscardDialog(true);
            return;
        }
        applyRoleSelection(nextId, roles);
    };

    const handleRoleComboChange = (v: string) => {
        const byId = roles.find((r) => String(r.id) === v);
        if (byId) {
            requestSelectRole(String(byId.id));
            return;
        }
        if (v === '') {
            if (roles[0]) {
                requestSelectRole(String(roles[0].id));
            }
            return;
        }
        setRoleComboInput(v);
    };

    const requestBack = () => {
        if (isDirty) {
            setDiscardSwitchToRoleId(null);
            setNavigateAfterDiscard(true);
            setShowDiscardDialog(true);
            return;
        }
        navigate('/members/roles');
    };

    const handleConfirmDiscard = () => {
        setShowDiscardDialog(false);
        if (discardSwitchToRoleId) {
            applyRoleSelection(discardSwitchToRoleId, roles);
            setDiscardSwitchToRoleId(null);
        } else if (navigateAfterDiscard) {
            navigate('/members/roles');
        }
        setNavigateAfterDiscard(false);
    };

    const handleSave = async () => {
        if (!selectedRole || !canEditPermissions) return;
        const trimmedName = roleNameDraft.trim();
        if (!trimmedName) {
            showNotification(t('role.validation.nameRequired'), 'error');
            return;
        }
        setSaving(true);
        try {
            await api.updateRole({
                id: selectedRole.id,
                name: isProtectedRoleName ? selectedRole.name : trimmedName,
                display_name: displayNameDraft.trim() || null,
                description: selectedRole.description ?? '',
                permissions: permissionDraft,
            } as SystemRole);
            showNotification(t('role.permissionsPage.saveSuccess'), 'success');
            await loadRolesAndReselect(String(selectedRole.id));
            // LoggedInUser (and any role) changes server-side effective permissions; refresh session so UI/nav matches without waiting for poll / full reload.
            try {
                await refreshUser();
            } catch {
                /* ignore: /auth/me failure should not mask successful save */
            }
        } catch (e: unknown) {
            console.error(e);
            const err = e as { status?: number; message?: string; data?: { error?: string } };
            const bodyErr = typeof err?.data?.error === 'string' ? err.data.error : '';
            if (
                err?.status === 400 &&
                (bodyErr.includes('already exists') ||
                    bodyErr.includes('同名') ||
                    err.message?.includes('already exists'))
            ) {
                showNotification(t('role.message.duplicateRoleName'), 'error');
            } else {
                showNotification(err?.message || t('role.message.saveFailed'), 'error');
            }
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center items-center min-h-[400px]">
                <Loader2 className="animate-spin text-blue-600" size={32} />
            </div>
        );
    }

    if (roles.length === 0) {
        return (
            <PageLayout
                title={t('role.permissionsPage.title')}
                subtitle={t('role.permissionsPage.subtitle')}
                icon={<Shield size={28} className="text-blue-600" />}
                headerAction={
                    <button
                        type="button"
                        onClick={() => navigate('/members/roles')}
                        className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium"
                    >
                        <ChevronLeft size={18} /> {t('role.permissionsPage.backToRoles')}
                    </button>
                }
            >
                <div className="p-8 text-center text-gray-500">{t('role.permissionsPage.emptyRoles')}</div>
            </PageLayout>
        );
    }

    return (
        <PageLayout
            title={t('role.permissionsPage.title')}
            subtitle={t('role.permissionsPage.subtitle')}
            icon={<Shield size={28} className="text-blue-600" />}
            headerAction={
                <button
                    type="button"
                    onClick={requestBack}
                    className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium"
                >
                    <ChevronLeft size={18} /> {t('role.permissionsPage.backToRoles')}
                </button>
            }
        >
            <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto w-full">
                {!canEditPermissions && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        {t('role.permissionsPage.readOnlyHint')}
                    </div>
                )}
                <div className="w-full space-y-2">
                    <label className="block text-sm font-medium text-gray-700">
                        {t('role.permissionsPage.selectRole')}
                    </label>
                    <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                        <div className="w-full min-w-0 sm:max-w-2xl sm:flex-1">
                            <ComboBox
                                value={roleComboInput}
                                onChange={handleRoleComboChange}
                                options={roleComboOptions}
                                selectedOptionValue={selectedRoleId}
                                placeholder={t('role.permissionsPage.searchRolePlaceholder')}
                                emptyMessage={t('role.permissionsPage.roleComboEmpty')}
                                allowCustom={false}
                                disabled={saving}
                                className="w-full"
                            />
                        </div>
                        {canEditPermissions && (
                            <div className="flex w-full shrink-0 flex-wrap justify-end gap-3 sm:w-auto">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (selectedRole) {
                                            setRoleNameDraft(selectedRole.name ?? '');
                                            setRoleComboInput(formatRoleDisplayLabel(selectedRole));
                                            setDisplayNameDraft((selectedRole.display_name ?? '').trim());
                                            const perms = mergeRoleEditorPermissionKeys(selectedRole);
                                            setPermissionDraft(perms);
                                            setBaselineSnapshot(permSnapshot(perms));
                                        }
                                    }}
                                    disabled={!isDirty || saving}
                                    className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {t('role.permissionsPage.revert')}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSave}
                                    disabled={!isDirty || saving}
                                    className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {saving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                                    {t('role.permissionsPage.saveForRole')}
                                </button>
                            </div>
                        )}
                    </div>
                    {selectedRole?.description ? (
                        <p className="text-sm text-gray-500 pt-1">{selectedRole.description}</p>
                    ) : null}
                </div>

                <div className="w-full max-w-2xl space-y-4">
                    <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700" htmlFor="role-permissions-role-name">
                            {isProtectedRoleName
                                ? t('role.permissionsPage.systemRoleName')
                                : t('role.permissionsPage.roleName')}
                        </label>
                        <PlainTextInput
                            id="role-permissions-role-name"
                            value={roleNameDraft}
                            onChange={(e) => setRoleNameDraft(e.target.value)}
                            readOnly={isProtectedRoleName || !canEditPermissions}
                            disabled={isProtectedRoleName || !canEditPermissions || saving}
                            className={`w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none ${
                                isProtectedRoleName || !canEditPermissions ? 'bg-gray-100 cursor-not-allowed text-gray-600' : ''
                            }`}
                            placeholder={t('role.permissionsPage.roleName')}
                            autoComplete="off"
                        />
                        {isProtectedRoleName ? (
                            <p className="text-xs text-gray-500">{t('role.permissionsPage.loggedInUserNameHint')}</p>
                        ) : canEditPermissions ? (
                            <p className="text-xs text-gray-500">{t('role.permissionsPage.roleNameHint')}</p>
                        ) : null}
                    </div>
                    <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700" htmlFor="role-permissions-display-name">
                            {t('role.permissionsPage.displayName')}
                        </label>
                        <PlainTextInput
                            id="role-permissions-display-name"
                            value={displayNameDraft}
                            onChange={(e) => setDisplayNameDraft(e.target.value)}
                            readOnly={!canEditPermissions}
                            disabled={!canEditPermissions || saving}
                            className={`w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none ${
                                !canEditPermissions ? 'bg-gray-100 cursor-not-allowed text-gray-600' : ''
                            }`}
                            placeholder={t('role.permissionsPage.displayNamePlaceholder')}
                            maxLength={100}
                            autoComplete="off"
                        />
                        {canEditPermissions ? (
                            <p className="text-xs text-gray-500">{t('role.permissionsPage.displayNameHint')}</p>
                        ) : null}
                    </div>
                </div>

                <div className="border border-gray-200 rounded-xl p-4 sm:p-5 bg-gray-50/50 w-full">
                    <RolePermissionEditor
                        permissions={permissionDraft}
                        onChange={setPermissionDraft}
                        disabled={saving || !canEditPermissions}
                        inheritedPermissions={inheritedPermissions}
                    />
                </div>
            </div>

            <ConfirmDialog
                isOpen={showDiscardDialog}
                title={t('dialog.discard.title')}
                message={t('dialog.discard.message')}
                confirmText={t('dialog.discard.confirm')}
                onConfirm={handleConfirmDiscard}
                onCancel={() => {
                    setShowDiscardDialog(false);
                    setDiscardSwitchToRoleId(null);
                    setNavigateAfterDiscard(false);
                }}
                variant="warning"
            />
        </PageLayout>
    );
};

export default RolePermissionsPage;
