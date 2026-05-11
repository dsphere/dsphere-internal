import React, { useState, useEffect, useMemo } from 'react';
import { SystemRole } from '../../types';
import { api } from '../../services/api';
import { Plus, Shield, Trash2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import CardListActionButton from '../uicontrols/CardListActionButton';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import RoleDrawer from './RoleDrawer';
import { LOGGED_IN_USER_ROLE_NAME, isRoleProtectedFromDelete } from '../../constants/permissions';
import { formatRoleDisplayLabel } from '../../utils/formatRoleDisplayLabel';
import { mergeRoleEditorPermissionKeys } from '../../utils/rolePermissionArrays';
import { tUiPermissionLabel } from '../../utils/rolePermissionLabels';

const UI_PERMISSION_PREVIEW_LIMIT = 3;

const RoleList: React.FC = () => {
    const { t } = useLanguage();
    const { refreshUser } = useAuth();
    const { showNotification } = useNotification();
    const [roles, setRoles] = useState<SystemRole[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedRole, setSelectedRole] = useState<Partial<SystemRole> | null>(null);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

    const sortedRoles = useMemo(() => {
        const li = LOGGED_IN_USER_ROLE_NAME;
        return [...roles].sort((a, b) => {
            if (a.name === li) return -1;
            if (b.name === li) return 1;
            return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
        });
    }, [roles]);
    const loggedInUserUiPermissionKeys = useMemo(() => {
        const baselineRole = roles.find((r) => r.name === LOGGED_IN_USER_ROLE_NAME);
        if (!baselineRole) return new Set<string>();
        return new Set(
            mergeRoleEditorPermissionKeys(baselineRole).filter((permissionKey) =>
                permissionKey.startsWith('UI_'),
            ),
        );
    }, [roles]);

    useEffect(() => {
        loadRoles();
    }, []);

    const loadRoles = async () => {
        try {
            setLoading(true);
            const data = await api.getRoles();
            setRoles(data);
        } catch (err) {
            console.error('Failed to load roles', err);
            showNotification(t('role.message.loadFailed'), 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleCreateStart = () => {
        setSelectedRole(null);
        setIsCreating(true);
        setIsDrawerOpen(true);
    };

    const handleEditStart = (role: SystemRole) => {
        setSelectedRole(role);
        setIsCreating(false);
        setIsDrawerOpen(true);
    };

    const handleSave = async (roleData: Partial<SystemRole>) => {
        if (!roleData.name) {
            showNotification(t('role.validation.nameRequired'), 'error');
            return;
        }

        try {
            if (isCreating) {
                await api.createRole({
                    name: roleData.name,
                    display_name: roleData.display_name ?? null,
                    description: roleData.description,
                    permissions: roleData.permissions ?? [],
                });
                showNotification(t('role.message.created'), 'success');
            } else if (roleData.id) {
                await api.updateRole({
                    id: roleData.id,
                    name: roleData.name,
                    display_name: roleData.display_name ?? null,
                    description: roleData.description,
                    permissions: roleData.permissions ?? [],
                } as SystemRole);
                showNotification(t('role.message.updated'), 'success');
            }
            setIsDrawerOpen(false);
            loadRoles();
            try {
                await refreshUser();
            } catch {
                /* ignore: /auth/me failure should not mask successful save */
            }
        } catch (err) {
            console.error(err);
            showNotification(t('role.message.saveFailed'), 'error');
        }
    };

    const handleDelete = async () => {
        if (!showDeleteConfirm) return;
        try {
            await api.deleteRole(showDeleteConfirm);
            showNotification(t('role.message.deleted'), 'success');
            loadRoles();
            setIsDrawerOpen(false);
            try {
                await refreshUser();
            } catch {
                /* ignore: /auth/me failure should not mask successful delete */
            }
        } catch (err: any) {
            const msg = String(err?.message || '');
            const status = err?.status ?? err?.response?.status;
            if (msg.includes('foreign key')) {
                showNotification(t('role.message.deleteAssigned'), 'error');
            } else if (status === 400 || msg.includes('protected')) {
                showNotification(t('role.message.deleteProtected'), 'error');
            } else {
                showNotification(t('role.message.deleteFailed'), 'error');
            }
        } finally {
            setShowDeleteConfirm(null);
        }
    };

    const headerActions = (
        <div className="flex flex-wrap items-center justify-end gap-2">
            <CardListActionButton
                variant="primary"
                icon={<Plus size={18} />}
                label={t('role.list.addRole')}
                onClick={handleCreateStart}
            />
        </div>
    );

    return (
        <StandardCardList
            title={t('role.list.permissionRoles')}
            subtitle={t('role.list.cardDescription')}
            titleIcon={<Shield className="text-purple-600 shrink-0" size={22} />}
            headerActions={headerActions}
        >
            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-1/4 min-w-[8rem]`}>
                                {t('role.table.name')}
                            </th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('role.table.description')}</th>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} min-w-[16rem]`}>
                                {t('role.table.uiPermissions')}
                            </th>
                            <th
                                className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} min-w-[13rem] px-4 text-right`}
                                aria-label={t('role.list.columnActions')}
                            />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {loading ? (
                            <tr>
                                <td colSpan={4} className="px-6 py-16 text-center text-gray-500">
                                    {t('role.loading')}
                                </td>
                            </tr>
                        ) : sortedRoles.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="px-6 py-16 text-center text-gray-500">
                                    {t('role.permissionsPage.emptyRoles')}
                                </td>
                            </tr>
                        ) : (
                            sortedRoles.map((role) => {
                                    const uiPermissionItems = mergeRoleEditorPermissionKeys(role)
                                        .filter((k) => k.startsWith('UI_'))
                                        .filter(
                                            (k) =>
                                                role.name === LOGGED_IN_USER_ROLE_NAME ||
                                                !loggedInUserUiPermissionKeys.has(k),
                                        )
                                        .map((k) => ({ key: k, label: tUiPermissionLabel(t, k) }));
                                    const previewItems = uiPermissionItems.slice(0, UI_PERMISSION_PREVIEW_LIMIT);
                                    const hiddenCount = Math.max(0, uiPermissionItems.length - previewItems.length);

                                    return (
                                    <tr
                                        key={role.id}
                                        className={`${STANDARD_CARD_LIST_STYLES.listRow} group cursor-pointer`}
                                        onClick={() => handleEditStart(role)}
                                    >
                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                            <div className="font-semibold text-gray-800 flex items-center gap-2 min-w-0">
                                                <Shield size={16} className="text-purple-500 shrink-0" />
                                                <span className="truncate">{formatRoleDisplayLabel(role)}</span>
                                            </div>
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600`}>
                                            <span className="line-clamp-2">{role.description || '-'}</span>
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} align-middle`}>
                                            {previewItems.length > 0 ? (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {previewItems.map((item) => (
                                                        <span
                                                            key={item.key}
                                                            className="inline-flex max-w-full items-center rounded-md border border-emerald-100 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700"
                                                            title={`${item.label} · ${item.key}`}
                                                        >
                                                            <span className="truncate">{item.label}</span>
                                                        </span>
                                                    ))}
                                                    {hiddenCount > 0 ? (
                                                        <span
                                                            className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600"
                                                            title={t('role.table.moreUiPermissions').replace('{count}', String(hiddenCount))}
                                                        >
                                                            +{hiddenCount}
                                                        </span>
                                                    ) : null}
                                                </div>
                                            ) : (
                                                <span className="text-sm text-gray-500">{t('role.list.noGrantedUi')}</span>
                                            )}
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} min-w-[13rem] px-4 text-right align-middle`}>
                                            <div className="flex justify-end gap-1.5 opacity-0 pointer-events-none transition-opacity group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto">
                                                {!isRoleProtectedFromDelete(role.name) ? (
                                                    /* eslint-disable-next-line no-restricted-syntax -- row hover action */
                                                    <button
                                                        type="button"
                                                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-medium leading-none text-red-600 transition-colors hover:bg-red-100"
                                                        title={t('common.delete')}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setShowDeleteConfirm(role.id);
                                                        }}
                                                    >
                                                        <Trash2 size={12} className="shrink-0" />
                                                        <span>{t('common.delete')}</span>
                                                    </button>
                                                ) : null}
                                            </div>
                                        </td>
                                    </tr>
                                    );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            <RoleDrawer
                isOpen={isDrawerOpen}
                onClose={() => setIsDrawerOpen(false)}
                role={selectedRole}
                isCreating={isCreating}
                onSave={handleSave}
                onDelete={
                    selectedRole && isRoleProtectedFromDelete(selectedRole.name)
                        ? undefined
                        : (id) => setShowDeleteConfirm(id)
                }
                allRoles={roles}
            />

            <ConfirmDialog
                isOpen={!!showDeleteConfirm}
                title={t('role.confirm.deleteTitle')}
                message={t('role.confirm.deleteMessage')}
                onConfirm={handleDelete}
                onCancel={() => setShowDeleteConfirm(null)}
                variant="danger"
            />
        </StandardCardList>
    );
};

export default RoleList;
