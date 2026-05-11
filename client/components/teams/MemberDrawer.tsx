
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { SalesMember, Team, SystemRole } from '../../types';
import { Save, User, Briefcase, ChevronDown, Trash2, Edit2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { maskEmail, maskPhone, shouldMaskData } from '../../utils/maskData';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';
import { formatRoleDisplayLabel, stripRoleDisplayTechnicalSuffix } from '../../utils/formatRoleDisplayLabel';
import { formatUserFacingRolesSummary, isLikelyNumericRoleId } from '../../utils/userFacingRoleLabel';

interface MemberDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    member: SalesMember | null;
    onSave?: (member: SalesMember) => void;
    onDelete?: (memberId: string) => void;
    allMembers?: SalesMember[];
    allTeams?: Team[];
    allRoles?: SystemRole[];
    currentUserRole?: string | string[];
    canManageMembers?: boolean;
}

const MemberDrawer: React.FC<MemberDrawerProps> = ({ isOpen, onClose, member, onSave, onDelete, allMembers, allTeams, allRoles, currentUserRole, canManageMembers = false }) => {
    const { t } = useLanguage();
    /** Baseline role is merged server-side; do not assign explicitly. */
    const assignableRoles = useMemo(
        () => (allRoles || []).filter((r) => r.name !== LOGGED_IN_USER_ROLE_NAME),
        [allRoles],
    );
    const labelForAssignedRoleName = useCallback(
        (roleName: string) => {
            if (isLikelyNumericRoleId(roleName) && allRoles?.length) {
                const idNum = Number(roleName);
                const byId = allRoles.find((x) => Number(x.id) === idNum || String(x.id) === roleName);
                if (byId) return formatRoleDisplayLabel(byId);
                return '';
            }
            const stripped = stripRoleDisplayTechnicalSuffix(roleName);
            const r = assignableRoles.find((x) => x.name === roleName || x.name === stripped);
            return r ? formatRoleDisplayLabel(r) : stripped || roleName;
        },
        [assignableRoles, allRoles],
    );
    const [formData, setFormData] = useState<Partial<SalesMember>>({});
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [showCloseDialog, setShowCloseDialog] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);

    const roleDropdownRef = React.useRef<HTMLDivElement>(null);

    // Determine if data should be masked
    const shouldMask = useMemo(() => shouldMaskData(currentUserRole), [currentUserRole]);

    // Use canManageMembers prop for edit permission (Admin or HR only)
    const canEdit = canManageMembers;

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (roleDropdownRef.current && !roleDropdownRef.current.contains(event.target as Node)) {
                setIsRoleDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    useEffect(() => {
        if (member) {
            setFormData({
                ...member,
                roles: member.roles || (member.role ? [member.role] : [])
            });
            setIsEditMode(false);
        } else {
            setFormData({
                role: 'Sales', // Default role
                roles: ['Sales']
            });
            setIsEditMode(canEdit);
        }
        setIsDirty(false); // Reset dirty state
    }, [member, isOpen, canEdit]);

    if (!isOpen) return null;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        if (!canEdit) return;
        setIsDirty(true);
        const { name, value } = e.target;

        if (name === 'teamId') {
            // Auto-assign manager from team if available
            const selectedTeam = allTeams?.find(t => t.id === value);
            if (selectedTeam && selectedTeam.managerId) {
                setFormData(prev => ({
                    ...prev,
                    teamId: value,
                    managerId: selectedTeam.managerId
                }));
            } else {
                setFormData(prev => ({ ...prev, teamId: value }));
            }
        } else {
            setFormData(prev => ({
                ...prev,
                [name]: (name === 'activeClients' || name === 'totalRevenue') ? Number(value) : value
            }));
        }
    }

    // Removed manual page access handling since it's now derived from role




    const handleRoleToggle = (roleName: string) => {
        if (!canEdit) return;
        setIsDirty(true);
        setFormData(prev => {
            const currentRoles = prev.roles || [];
            let newRoles;
            if (currentRoles.includes(roleName)) {
                newRoles = currentRoles.filter(r => r !== roleName);
            } else {
                newRoles = [...currentRoles, roleName];
            }

            // Recalculate permissions (Merge all roles)
            const newPermissions = new Set<string>();
            if (allRoles) {
                newRoles.forEach(rName => {
                    const r = allRoles.find(ar => ar.name === rName);
                    if (r && r.permissions) {
                        r.permissions.forEach(p => newPermissions.add(p));
                    }
                });
            }

            return {
                ...prev,
                roles: newRoles,
                role: newRoles[0] || '', // Update primary role for compatibility
                pageAccess: Array.from(newPermissions)
            };
        });
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!canEdit) return;
        if (onSave) {
            onSave(formData as SalesMember);
        }
        setIsDirty(false);
    }

    const handleCancelEdit = () => {
        if (!member) {
            onClose();
        } else {
            setFormData({ ...member });
            setIsEditMode(false);
            setIsDirty(false);
        }
    };

    const handleDeleteClick = () => {
        setShowDeleteConfirm(true);
    }

    const confirmDelete = () => {
        if (onDelete && member?.id) {
            onDelete(member.id);
        }
        setShowDeleteConfirm(false);
    }

    const handleAttemptClose = () => {
        if (isDirty) {
            setShowCloseDialog(true);
        } else {
            onClose();
        }
    };

    const handleForceClose = () => {
        setShowCloseDialog(false);
        onClose();
    };

    const isDisabled = !isEditMode || !canEdit;

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={handleAttemptClose}
                title={member ? (isEditMode ? t('member.drawer.title.edit') : (formData.name || t('member.drawer.title.edit'))) : t('member.drawer.title.add')}
                subtitle={formData.email || undefined}
                widthClass="MiddleDrawerWidth"
                headerIcon={<User size={18} />}
                headerActions={member && !isEditMode && canEdit ? (
                    <button
                        type="button"
                        onClick={() => setIsEditMode(true)}
                        className="flex items-center gap-2 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/30 rounded-lg transition-colors text-sm font-medium"
                    >
                        <Edit2 size={16} /> {t('common.edit')}
                    </button>
                ) : undefined}
                footer={(
                    <>
                        <div className="mr-auto">
                            {!isDisabled && member && onDelete && canEdit && (
                                <button
                                    type="button"
                                    onClick={handleDeleteClick}
                                    className="px-4 py-2 bg-red-50 text-red-600 border border-red-100 rounded-lg hover:bg-red-100 transition-colors font-medium flex items-center gap-2"
                                >
                                    <Trash2 size={18} /> {t('common.delete')}
                                </button>
                            )}
                        </div>
                        {isEditMode && canEdit ? (
                            <>
                                <button
                                    type="button"
                                    onClick={handleCancelEdit}
                                    className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    form="member-form"
                                    className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                                >
                                    <Save size={18} /> {t('common.save')}
                                </button>
                            </>
                        ) : (
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                            >
                                {t('common.close')}
                            </button>
                        )}
                    </>
                )}
            >
                <div>
                    <form
                        id="member-form"
                        onSubmit={handleSubmit}
                        className="space-y-6"
                    >
                            {/* Profile Header */}
                            <div className="flex items-center gap-4 mb-2">
                                {(() => {
                                    const drawerUrl = getPrivateAvatarProxyUrl(formData.avatarUrl);
                                    const drawerName = formData.name || '?';
                                    const drawerInitials = drawerName.slice(0, 2).toUpperCase();
                                    return drawerUrl && drawerUrl.length > 10 ? (
                                        <img
                                            src={drawerUrl}
                                            alt={formData.name}
                                            className="w-20 h-20 rounded-full object-cover border-4 border-white shadow-md"
                                        />
                                    ) : (
                                        <div className="w-20 h-20 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-2xl font-bold border-4 border-white shadow-md">
                                            {drawerInitials}
                                        </div>
                                    );
                                })()}
                                <div>
                                    <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                                        {formData.name || t('member.drawer.fallbackName')}
                                    </h3>
                                    <p className="text-blue-600 font-medium flex items-center gap-1">
                                        <Briefcase size={14} /> {formData.roleTitle || t('member.role.defaultTitle')}
                                    </p>
                                </div>
                            </div>

                            {/* Personal Info */}
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                                    <User size={16} /> {t('member.drawer.personalInfo')}
                                </h3>
                                <div className="space-y-3">
                                    <div>
                                        <label className="text-xs font-medium text-gray-500">{t('member.drawer.fullName')}</label>
                                        <input
                                            required
                                            name="name"
                                            value={formData.name || ''}
                                            onChange={handleChange}
                                            disabled={isDisabled}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all disabled:bg-gray-50 disabled:text-gray-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-500">{t('member.drawer.jobTitle')}</label>
                                        <div className="relative">
                                            <Briefcase size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                            <input
                                                name="roleTitle"
                                                value={formData.roleTitle || ''}
                                                onChange={handleChange}
                                                disabled={isDisabled}
                                                placeholder={t('member.placeholder.jobTitle')}
                                                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all disabled:bg-gray-50 disabled:text-gray-500"
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-xs font-medium text-gray-500">{t('member.drawer.email')}</label>
                                            <input
                                                required
                                                name="email"
                                                type="email"
                                                value={shouldMask && !isEditMode ? maskEmail(formData.email) : (formData.email || '')}
                                                onChange={handleChange}
                                                disabled={isDisabled}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all disabled:bg-gray-50 disabled:text-gray-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-xs font-medium text-gray-500">{t('member.drawer.phone')}</label>
                                            <input
                                                name="phone"
                                                value={shouldMask && !isEditMode ? maskPhone(formData.phone) : (formData.phone || '')}
                                                onChange={handleChange}
                                                disabled={isDisabled}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all disabled:bg-gray-50 disabled:text-gray-500"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-500">{t('member.drawer.location')}</label>
                                        <input
                                            name="location"
                                            value={formData.location || ''}
                                            onChange={handleChange}
                                            disabled={isDisabled}
                                            placeholder={t('member.placeholder.location')}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all disabled:bg-gray-50 disabled:text-gray-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-500 mb-2 block">{t('member.drawer.systemRole')}</label>
                                        <div className="relative" ref={roleDropdownRef}>
                                            <div
                                                className={`
                                                w-full px-3 py-2 border rounded-lg flex justify-between items-center cursor-pointer transition-all bg-white
                                                ${isDisabled ? 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed' : 'border-gray-300 hover:border-blue-400'}
                                                ${isRoleDropdownOpen ? 'ring-2 ring-blue-100 border-blue-500' : ''}
                                            `}
                                                onClick={() => !isDisabled && setIsRoleDropdownOpen(!isRoleDropdownOpen)}
                                            >
                                                <div className="flex flex-wrap gap-1">
                                                    {formData.roles && formData.roles.length > 0 ? (
                                                        formData.roles.map((r) => {
                                                            const lbl = labelForAssignedRoleName(r);
                                                            if (!lbl) return null;
                                                            return (
                                                                <span key={r} className="bg-blue-50 text-blue-700 text-xs px-2 py-0.5 rounded border border-blue-100">
                                                                    {lbl}
                                                                </span>
                                                            );
                                                        })
                                                    ) : (
                                                        <span className="text-gray-400">{t('member.role.select')}</span>
                                                    )}
                                                </div>
                                                <ChevronDown size={16} className={`text-gray-400 transition-transform ${isRoleDropdownOpen ? 'rotate-180' : ''}`} />
                                            </div>

                                            {isRoleDropdownOpen && (
                                                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-60 overflow-y-auto p-2">
                                                    {allRoles != null ? (
                                                        assignableRoles.length > 0 ? (
                                                            assignableRoles.map(role => (
                                                                <label key={role.id} className="flex items-center gap-3 p-2 rounded hover:bg-gray-50 cursor-pointer transition-colors">
                                                                    <div className={`
                                                                w-4 h-4 rounded border flex items-center justify-center transition-colors
                                                                ${formData.roles?.includes(role.name) ? 'bg-blue-600 border-blue-600' : 'bg-white border-gray-300'}
                                                            `}>
                                                                        {formData.roles?.includes(role.name) && (
                                                                            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                            </svg>
                                                                        )}
                                                                    </div>
                                                                    <input
                                                                        type="checkbox"
                                                                        className="hidden"
                                                                        checked={formData.roles?.includes(role.name) || false}
                                                                        onChange={() => handleRoleToggle(role.name)}
                                                                    />
                                                                    <div>
                                                                        <div className="text-sm font-medium text-gray-700">{formatRoleDisplayLabel(role)}</div>
                                                                        {role.description && <div className="text-xs text-gray-500">{role.description}</div>}
                                                                    </div>
                                                                </label>
                                                            ))
                                                        ) : (
                                                            <div className="text-sm text-gray-500 p-2">{t('member.role.none')}</div>
                                                        )
                                                    ) : (
                                                        <div className="text-sm text-gray-500 p-2">{t('member.role.none')}</div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        <p className="text-[10px] text-gray-400 mt-1">
                                            {t('member.role.hint')}
                                        </p>
                                    </div>
                                    {allMembers && (
                                        <div>
                                            <label className="text-xs font-medium text-gray-500">{t('member.manager.label')}</label>
                                            <div className="relative">
                                                <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                                                <select
                                                    name="managerId"
                                                    value={formData.managerId || ''}
                                                    onChange={handleChange}
                                                    disabled={isDisabled}
                                                    className="w-full pl-9 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none disabled:bg-gray-50 disabled:text-gray-500"
                                                >
                                                    <option value="">{t('member.manager.none')}</option>
                                                    {allMembers
                                                        .map((m) => {
                                                            const roleSummary = formatUserFacingRolesSummary(m.role, m.roles, allRoles);
                                                            return (
                                                                <option key={m.id} value={m.id}>
                                                                    {roleSummary ? `${m.name} (${roleSummary})` : m.name}
                                                                </option>
                                                            );
                                                        })
                                                    }
                                                </select>
                                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                                            </div>
                                        </div>
                                    )}
                                    {allTeams && (
                                        <div>
                                            <label className="text-xs font-medium text-gray-500">{t('member.team.label')}</label>
                                            <div className="relative">
                                                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 flex items-center justify-center w-3">
                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" /></svg>
                                                </div>
                                                <select
                                                    name="teamId"
                                                    value={formData.teamId || ''}
                                                    onChange={handleChange}
                                                    disabled={isDisabled}
                                                    className="w-full pl-9 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none disabled:bg-gray-50 disabled:text-gray-500"
                                                >
                                                    <option value="">{t('member.team.none')}</option>
                                                    {allTeams.map((team) => (
                                                        <option key={team.id} value={team.id}>
                                                            {team.name}
                                                        </option>
                                                    ))}
                                                </select>
                                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                    </form>
                </div>
            </StandardDrawer>

            <ConfirmDialog
                isOpen={showDeleteConfirm}
                title={t('dialog.confirmDelete.title')}
                message={t('dialog.confirmDelete.message')}
                onConfirm={confirmDelete}
                onCancel={() => setShowDeleteConfirm(false)}
            />

            <ConfirmDialog
                isOpen={showCloseDialog}
                title={t('dialog.discard.title')}
                message={t('dialog.discard.message')}
                confirmText={t('dialog.discard.confirm')}
                onConfirm={handleForceClose}
                onCancel={() => setShowCloseDialog(false)}
                variant="warning"
            />
        </>
    );
};

export default MemberDrawer;
