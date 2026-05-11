import React from 'react';
import { ClipboardList, FileText, Link2, Zap } from 'lucide-react';
import { ProductLine, RDTask, SalesMember } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { formatDateTimeShort } from '../../utils/dateDisplay';
import { StandardDrawerReadOnlyField } from '../uicontrols/StandardDrawer';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { getVibeAgentLogoUrl } from '../uicontrols/VibeAgentBrand';

interface ReadonlyCustomerItem {
    id: string;
    name: string;
    logo: string;
}

interface RDTaskReadonlyDetailsProps {
    formData: Partial<RDTask>;
    selectedPrdDoc?: { id?: string; name: string; file_path?: string };
    selectedProductLine?: ProductLine;
    selectedProductLineName: string;
    selectedIterationName: string;
    selectedAssignee?: SalesMember;
    members: SalesMember[];
    selectedAssigneeName: string;
    selectedBlockedByTaskLabel: string;
    readonlyCustomers: ReadonlyCustomerItem[];
    dueDateText: string;
    currentStatus: RDTask['status'];
    quickStatusOptions: RDTask['status'][];
    quickStatusSaving: RDTask['status'] | null;
    onQuickStatusChange: (status: RDTask['status']) => void;
    getStatusLabel: (status: RDTask['status']) => string;
    onReadonlyDetailContentClick: (e: React.MouseEvent<HTMLDivElement>) => void;
    /** Resolved title for linked roadmap product requirement (Issue / Dev Task). */
    productRequirementReadonlyLabel?: string;
}

/** Matches StandardDrawer / sales-overview readonly label line */
const ReadonlySectionLabel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
    <div className={`text-[10px] font-medium uppercase tracking-[0.04em] ${className || 'text-[#6B778C]'}`}>{children}</div>
);

const ReadonlyCardHeader: React.FC<{ icon: React.ReactNode; title: string }> = ({ icon, title }) => (
    <h3 className="text-[11px] font-medium text-[#6B778C] uppercase tracking-[0.04em] flex items-center gap-2 mb-1">
        {icon}
        {title}
    </h3>
);

const RDTaskReadonlyDetails: React.FC<RDTaskReadonlyDetailsProps> = ({
    formData,
    selectedPrdDoc,
    selectedProductLine,
    selectedProductLineName,
    selectedIterationName,
    selectedAssignee,
    members,
    selectedAssigneeName,
    selectedBlockedByTaskLabel,
    readonlyCustomers,
    dueDateText,
    currentStatus,
    quickStatusOptions,
    quickStatusSaving,
    onQuickStatusChange,
    getStatusLabel,
    onReadonlyDetailContentClick,
    productRequirementReadonlyLabel = ''
}) => {
    const { t } = useLanguage();
    const getCategoryLabel = (category?: string) => {
        const normalized = String(category || '').trim();
        if (normalized === 'Product Demand') return t('rdtask.drawer.category.productDemand');
        if (normalized === 'Issue') return t('rdtask.drawer.category.issue');
        if (normalized === 'Dev Task') return t('rdtask.drawer.category.devTask');
        if (normalized === 'Test Task') return t('rdtask.drawer.category.testTask');
        if (normalized === 'Product Task') return t('rdtask.drawer.category.productTask');
        return normalized;
    };
    const getPriorityLabel = (priority?: string) => {
        const normalized = String(priority || '').trim();
        if (normalized === 'Low') return t('rdtask.drawer.priority.low');
        if (normalized === 'Medium') return t('rdtask.drawer.priority.medium');
        if (normalized === 'High') return t('rdtask.drawer.priority.high');
        if (normalized === 'Critical') return t('rdtask.drawer.priority.critical');
        return normalized;
    };

    const hasHtmlContent = (value?: string) => {
        const html = String(value || '');
        if (/<(img|video|iframe|svg|canvas|object|embed)\b/i.test(html)) {
            return true;
        }
        return html
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/gi, ' ')
            .trim().length > 0;
    };

    const hasDescription = hasHtmlContent(String(formData.description || ''));
    const hasExpectation = hasHtmlContent(String(formData.expectation || ''));
    const hasCategory = Boolean(String(formData.category || '').trim());
    const hasProductModule = Boolean(String(formData.productModule || '').trim());
    const hasProductLine = Boolean(String(selectedProductLineName || '').trim());
    const hasProductPage = Boolean(String(formData.productPage || '').trim());
    const hasPrdLink = Boolean(String(formData.prdLink || '').trim());
    const hasIteration = Boolean(String(formData.iterationId || '').trim());
    const hasStatus = Boolean(String(currentStatus || '').trim());
    const hasPriority = Boolean(String(formData.priority || '').trim());
    const hasAssignedTo = Boolean(String(selectedAssigneeName || '').trim()) && String(selectedAssigneeName || '').trim() !== t('common.none');
    const assigneeType = String(formData.assigneeType || '').trim().toLowerCase();
    const assigneeAgentType = String(formData.assigneeAgentType || '').trim();
    const isAgentAssignee = assigneeType === 'agent' || Boolean(assigneeAgentType);
    const assignedToAvatarUrl = isAgentAssignee
        ? (getVibeAgentLogoUrl(assigneeAgentType) || undefined)
        : (selectedAssignee?.avatarUrl || (selectedAssignee as any)?.avatar);
    const followerIds = (Array.isArray(formData.followerIds) ? formData.followerIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean);
    const followerNames = (Array.isArray(formData.followerNames) ? formData.followerNames : [])
        .map((name) => String(name || '').trim())
        .filter(Boolean);
    const readonlyFollowers = followerIds.length > 0
        ? followerIds.map((id) => {
            const matched = members.find((member) => String(member.id) === id);
            return {
                key: id,
                name: matched?.name || id,
                avatarUrl: matched?.avatarUrl || (matched as any)?.avatar || ''
            };
        })
        : followerNames.map((name) => ({
            key: name,
            name,
            avatarUrl: ''
        }));
    const hasFollowers = readonlyFollowers.length > 0;
    const hasDueDate = Boolean(String(formData.dueDate || '').trim());
    const hasCreatedAt = Boolean(String(formData.createdAt || '').trim());
    const hasCreatedBy = Boolean(String(formData.createdByName || formData.createdBy || '').trim());
    const hasBlockedByTask = Boolean(String(formData.blockedByTaskId || '').trim());
    const hasBlockerReason = Boolean(String(formData.blockerReason || '').trim());
    const showLinkedProductRequirement = (formData.category === 'Issue' || formData.category === 'Dev Task')
        && Boolean(String(formData.productRequirementId || '').trim());
    const createdAtText = hasCreatedAt ? formatDateTimeShort(formData.createdAt) : '';
    const createdById = String(formData.createdBy || '').trim();
    const createdByName = String(formData.createdByName || '').trim();
    const creatorMember = createdById ? members.find((member) => String(member.id) === createdById) : undefined;
    const createdByLabel = createdByName || creatorMember?.name || createdById;
    const createdByAvatarUrl = creatorMember?.avatarUrl || (creatorMember as any)?.avatar || '';
    const STATUS_BADGE_COLORS: Record<string, string> = {
        New: 'bg-[#EBECF0] text-[#42526E] border-[#DFE1E6]',
        InProgress: 'bg-[#DEEBFF] text-[#0747A6] border-[#B3D4FF]',
        ReadyForTest: 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        Testing: 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        TestFailed: 'bg-[#FFEBE6] text-[#BF2600] border-[#FFBDAD]',
        Closed: 'bg-[#E3FCEF] text-[#006644] border-[#ABF5D1]',
        Rejected: 'bg-[#FFEBE6] text-[#BF2600] border-[#FFBDAD]',
        Suspended: 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        UnderPRD: 'bg-[#DEEBFF] text-[#0747A6] border-[#B3D4FF]',
        DonePRD: 'bg-[#E3FCEF] text-[#006644] border-[#ABF5D1]',
        Developing: 'bg-[#DEEBFF] text-[#0747A6] border-[#B3D4FF]',
        Developed: 'bg-[#E3FCEF] text-[#006644] border-[#ABF5D1]',
        ReadyForTesting: 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        Tested: 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        OnHold: 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        Online: 'bg-[#E3FCEF] text-[#006644] border-[#ABF5D1]',
        Deployed: 'bg-[#E3FCEF] text-[#006644] border-[#ABF5D1]'
    };
    const PRIORITY_BADGE_COLORS: Record<string, string> = {
        Low: 'bg-[#EBECF0] text-[#42526E] border-[#DFE1E6]',
        Medium: 'bg-[#DEEBFF] text-[#0747A6] border-[#B3D4FF]',
        High: 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        Critical: 'bg-[#FFEBE6] text-[#BF2600] border-[#FFBDAD]'
    };
    const CATEGORY_BADGE_COLORS: Record<string, string> = {
        'Product Demand': 'bg-[#E3FCEF] text-[#006644] border-[#ABF5D1]',
        Issue: 'bg-[#FFEBE6] text-[#BF2600] border-[#FFBDAD]',
        'Dev Task': 'bg-[#DEEBFF] text-[#0747A6] border-[#B3D4FF]',
        'Test Task': 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]',
        'Product Task': 'bg-[#DEEBFF] text-[#0747A6] border-[#B3D4FF]'
    };
    const statusBadgeClass = STATUS_BADGE_COLORS[currentStatus] || 'bg-[#EBECF0] text-[#42526E] border-[#DFE1E6]';
    const priorityBadgeClass = PRIORITY_BADGE_COLORS[String(formData.priority || '').trim()] || 'bg-[#EBECF0] text-[#42526E] border-[#DFE1E6]';
    const categoryBadgeClass = CATEGORY_BADGE_COLORS[String(formData.category || '').trim()] || 'bg-[#EBECF0] text-[#42526E] border-[#DFE1E6]';

    /** StandardDrawer readonly value row: plain text, no gray inset box */
    const richValueShellClass = 'mt-2 text-sm text-[#172B4D] leading-6 prose prose-sm max-w-none';
    const chipRowClass = 'mt-2 flex flex-wrap gap-2';
    const chipClass = 'inline-flex items-center gap-2 text-[13px] text-[#172B4D] border border-[#DFE1E6] rounded px-2 py-2 bg-[#FAFBFC]';
    const readonlyCardClass = 'bg-white p-4 rounded-lg border border-[#DFE1E6] space-y-4';
    const standoutFieldClass = 'rounded-md border px-4 py-4';

    return (
        <div className="space-y-4">
            {(hasDescription || hasExpectation) && (
                <div className={readonlyCardClass}>
                    <ReadonlyCardHeader
                        icon={<FileText size={16} />}
                        title={t('rdtask.drawer.detailSubTab.overview')}
                    />
                    {hasDescription && (
                        <div className={`${standoutFieldClass} space-y-1 border-[#DFE1E6] bg-[#FAFBFC]`}>
                            <ReadonlySectionLabel>{t('rdtask.drawer.description')}</ReadonlySectionLabel>
                            <div
                                className={`${richValueShellClass} [&_img]:cursor-zoom-in`}
                                onClick={onReadonlyDetailContentClick}
                                dangerouslySetInnerHTML={{ __html: String(formData.description) }}
                            />
                        </div>
                    )}
                    {hasExpectation && (
                        <div className={`${standoutFieldClass} space-y-1 border-[#DFE1E6] bg-[#FAFBFC]`}>
                            <ReadonlySectionLabel>{t('rdtask.drawer.expectation')}</ReadonlySectionLabel>
                            <div
                                className={`${richValueShellClass} [&_img]:cursor-zoom-in`}
                                onClick={onReadonlyDetailContentClick}
                                dangerouslySetInnerHTML={{ __html: String(formData.expectation) }}
                            />
                        </div>
                    )}
                </div>
            )}

            {(readonlyCustomers.length > 0 || hasCategory || hasProductModule || hasProductLine || hasProductPage || showLinkedProductRequirement || hasPrdLink) && (
                <div className={readonlyCardClass}>
                    <ReadonlyCardHeader
                        icon={<Link2 size={16} />}
                        title={t('rdtask.drawer.relatedCustomers')}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        {readonlyCustomers.length > 0 && (
                            <div className="sm:col-span-2">
                                <ReadonlySectionLabel>{t('rdtask.drawer.relatedCustomers')}</ReadonlySectionLabel>
                                <div className={chipRowClass}>
                                    {readonlyCustomers.map((customer) => (
                                        <div key={customer.id} className={chipClass}>
                                            {customer.logo ? (
                                                <img
                                                    src={customer.logo}
                                                    alt={customer.name}
                                                    className="w-5 h-5 rounded object-contain border border-gray-100"
                                                />
                                            ) : (
                                                <div className="w-5 h-5 rounded bg-gray-100 text-[10px] font-semibold text-gray-600 flex items-center justify-center">
                                                    {String(customer.name).charAt(0).toUpperCase()}
                                                </div>
                                            )}
                                            <span>{customer.name}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {hasCategory && (
                            <div>
                                <ReadonlySectionLabel>{t('rdtask.drawer.taskCategory')}</ReadonlySectionLabel>
                                <div className="mt-1 min-h-[40px] flex items-center">
                                    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${categoryBadgeClass}`}>
                                        {getCategoryLabel(formData.category)}
                                    </span>
                                </div>
                            </div>
                        )}
                        {showLinkedProductRequirement && (
                            <StandardDrawerReadOnlyField
                                label={t('rdtask.drawer.productRequirement')}
                                value={
                                    productRequirementReadonlyLabel
                                        || t('rdtask.drawer.productRequirement.staleId').replace(
                                            '{id}',
                                            String(formData.productRequirementId || '').trim()
                                        )
                                }
                            />
                        )}
                        {hasProductModule && (
                            <StandardDrawerReadOnlyField
                                label={t('rdtask.drawer.productModule')}
                                value={String(formData.productModule || '')}
                            />
                        )}
                        {hasProductLine && (
                            <div>
                                <ReadonlySectionLabel>{t('rdtask.drawer.belongProduct')}</ReadonlySectionLabel>
                                <div className="mt-1 min-h-[40px] flex flex-wrap items-center gap-2 text-sm text-gray-900 leading-6">
                                    {selectedProductLine?.logo_url ? (
                                        <img
                                            src={selectedProductLine.logo_url}
                                            alt=""
                                            className="w-5 h-5 rounded object-contain border border-gray-100 shrink-0"
                                        />
                                    ) : (
                                        <span className="w-5 h-5 rounded bg-blue-50 text-[10px] font-semibold text-blue-700 inline-flex items-center justify-center shrink-0">
                                            {String(selectedProductLineName).charAt(0).toUpperCase()}
                                        </span>
                                    )}
                                    <span className="min-w-0 break-words">{selectedProductLineName}</span>
                                </div>
                            </div>
                        )}
                        {(hasProductPage || formData.qaModuleName || formData.qaResourceMenuRef?.segments?.length) && (
                            <StandardDrawerReadOnlyField
                                label={t('rdtask.drawer.belongModule')}
                                value={
                                    formData.qaResourceMenuRef?.segments?.length
                                        ? formData.qaResourceMenuRef.segments.map(s => s.name).join(' / ')
                                        : String(formData.qaModulePath || formData.qaModuleName || formData.productPage || '')
                                }
                            />
                        )}
                        {hasPrdLink && (
                            <div className="sm:col-span-2">
                                <ReadonlySectionLabel>{t('rdtask.drawer.prdDocumentLink')}</ReadonlySectionLabel>
                                <div className="mt-1">
                                    <a
                                        href={formData.prdLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-sm text-blue-600 hover:text-blue-800 break-all"
                                    >
                                        {selectedPrdDoc?.name || formData.prdLink}
                                    </a>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {(hasIteration || hasStatus || hasPriority || hasAssignedTo || hasFollowers || hasDueDate || hasCreatedAt || hasCreatedBy || hasBlockedByTask || hasBlockerReason) && (
                <div className={readonlyCardClass}>
                    <ReadonlyCardHeader
                        icon={<ClipboardList size={16} />}
                        title={t('rdtask.drawer.status')}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        {hasIteration && (
                            <StandardDrawerReadOnlyField
                                label={t('rdtask.drawer.iteration')}
                                value={selectedIterationName}
                            />
                        )}
                        {hasStatus && (
                            <div>
                                <ReadonlySectionLabel>{t('rdtask.drawer.status')}</ReadonlySectionLabel>
                                <div className="mt-1 min-h-[40px] flex items-center">
                                    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${statusBadgeClass}`}>
                                        {getStatusLabel(currentStatus)}
                                    </span>
                                </div>
                            </div>
                        )}
                        {hasPriority && (
                            <div>
                                <ReadonlySectionLabel>{t('rdtask.drawer.priority')}</ReadonlySectionLabel>
                                <div className="mt-1 min-h-[40px] flex items-center">
                                    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${priorityBadgeClass}`}>
                                        {getPriorityLabel(formData.priority)}
                                    </span>
                                </div>
                            </div>
                        )}
                        {hasAssignedTo && (
                            <div>
                                <ReadonlySectionLabel>{t('rdtask.drawer.assignedTo')}</ReadonlySectionLabel>
                                <div className={chipRowClass}>
                                    <div className={chipClass}>
                                        <UserNameAvatar
                                            name={selectedAssigneeName}
                                            avatarUrl={assignedToAvatarUrl}
                                            avatarSize={20}
                                            className="min-w-0"
                                            textClassName="text-sm text-gray-700 truncate"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                        {hasFollowers && (
                            <div className="sm:col-span-2">
                                <ReadonlySectionLabel>{t('rdtask.drawer.followers')}</ReadonlySectionLabel>
                                <div className={chipRowClass}>
                                    {readonlyFollowers.map((follower) => (
                                        <span key={follower.key} className={chipClass}>
                                            <UserNameAvatar
                                                name={follower.name}
                                                avatarUrl={follower.avatarUrl}
                                                avatarSize={20}
                                                className="min-w-0"
                                                textClassName="text-sm text-gray-700 truncate"
                                            />
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                        {hasDueDate && (
                            <StandardDrawerReadOnlyField
                                label={t('rdtask.drawer.dueDate')}
                                value={dueDateText}
                            />
                        )}
                        {hasCreatedAt && (
                            <StandardDrawerReadOnlyField
                                label={t('rdtask.drawer.createdTime')}
                                value={createdAtText}
                            />
                        )}
                        {hasCreatedBy && (
                            <div>
                                <ReadonlySectionLabel>{t('rdtask.drawer.createdBy')}</ReadonlySectionLabel>
                                <div className={chipRowClass}>
                                    <div className={chipClass}>
                                        <UserNameAvatar
                                            name={createdByLabel}
                                            avatarUrl={createdByAvatarUrl}
                                            avatarSize={20}
                                            className="min-w-0"
                                            textClassName="text-sm text-gray-700 truncate"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                        {hasBlockedByTask && (
                            <StandardDrawerReadOnlyField
                                label={t('rdtask.drawer.blockedByTask')}
                                value={selectedBlockedByTaskLabel}
                            />
                        )}
                        {hasBlockerReason && (
                            <div className="sm:col-span-2">
                                <StandardDrawerReadOnlyField
                                    label={t('rdtask.drawer.blockerReason')}
                                    value={String(formData.blockerReason || '')}
                                />
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div className={readonlyCardClass}>
                <ReadonlyCardHeader
                    icon={<Zap size={16} />}
                    title={t('rdtask.drawer.quickStatus')}
                />
                <div className="flex flex-wrap gap-2 mt-2">
                    {quickStatusOptions.map((statusOption) => {
                        const isActive = currentStatus === statusOption;
                        const isLoading = quickStatusSaving === statusOption;
                        const QUICK_STATUS_COLORS: Record<string, { active: string; inactive: string }> = {
                            InProgress: { active: 'bg-[#0C66E4] text-white border-[#0C66E4] hover:bg-[#0055CC]', inactive: 'bg-white text-[#42526E] border-[#DFE1E6] hover:bg-[#F4F5F7]' },
                            ReadyForTest: { active: 'bg-[#0C66E4] text-white border-[#0C66E4] hover:bg-[#0055CC]', inactive: 'bg-white text-[#42526E] border-[#DFE1E6] hover:bg-[#F4F5F7]' },
                            Testing: { active: 'bg-[#0C66E4] text-white border-[#0C66E4] hover:bg-[#0055CC]', inactive: 'bg-white text-[#42526E] border-[#DFE1E6] hover:bg-[#F4F5F7]' },
                            Closed: { active: 'bg-[#0C66E4] text-white border-[#0C66E4] hover:bg-[#0055CC]', inactive: 'bg-white text-[#42526E] border-[#DFE1E6] hover:bg-[#F4F5F7]' },
                            Rejected: { active: 'bg-[#0C66E4] text-white border-[#0C66E4] hover:bg-[#0055CC]', inactive: 'bg-white text-[#42526E] border-[#DFE1E6] hover:bg-[#F4F5F7]' },
                        };
                        const colorSet = QUICK_STATUS_COLORS[statusOption] ?? { active: 'bg-[#0C66E4] text-white border-[#0C66E4] hover:bg-[#0055CC]', inactive: 'bg-white text-[#42526E] border-[#DFE1E6] hover:bg-[#F4F5F7]' };
                        const quickStatusColorClass = isActive ? colorSet.active : colorSet.inactive;
                        return (
                            <button
                                key={statusOption}
                                type="button"
                                onClick={() => onQuickStatusChange(statusOption)}
                                disabled={Boolean(quickStatusSaving)}
                                className={`px-3 py-2 rounded-md text-sm font-medium border transition-colors ${quickStatusColorClass} disabled:opacity-60 disabled:cursor-not-allowed`}
                            >
                                {isLoading ? `${getStatusLabel(statusOption)}...` : getStatusLabel(statusOption)}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default RDTaskReadonlyDetails;
