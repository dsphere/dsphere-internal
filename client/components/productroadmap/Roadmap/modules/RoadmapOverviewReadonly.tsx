import React from 'react';
import { Layers, Hash, Activity, Flag, User, Calendar, Tags, FileText } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { ProductRoadmap, ProductLine, SalesMember } from '../../../../types';
import { format } from 'date-fns';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';

interface RoadmapOverviewReadonlyProps {
    roadmap: Partial<ProductRoadmap>;
    productLines: ProductLine[];
    members: SalesMember[];
}

const statusColors: Record<string, { bg: string; text: string; dot: string }> = {
    'Planning': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
    'In Progress': { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
    'Completed': { bg: 'bg-green-50', text: 'text-green-700', dot: 'bg-green-500' },
    'On Hold': { bg: 'bg-gray-100', text: 'text-gray-600', dot: 'bg-gray-400' },
    'Cancelled': { bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' },
};

const priorityColors: Record<string, { bg: string; text: string }> = {
    'Low': { bg: 'bg-gray-100', text: 'text-gray-600' },
    'Medium': { bg: 'bg-blue-50', text: 'text-blue-700' },
    'High': { bg: 'bg-orange-50', text: 'text-orange-700' },
    'Critical': { bg: 'bg-red-50', text: 'text-red-700' },
};

const RoadmapOverviewReadonly: React.FC<RoadmapOverviewReadonlyProps> = ({ roadmap, productLines, members }) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };

    const productLine = productLines.find(l => l.id === roadmap.productLineId);
    const resolveName = (id?: string, fallbackName?: string) => {
        if (fallbackName?.trim()) return fallbackName;
        if (!id) return null;
        return (members || []).find(m => String(m.id) === String(id))?.name || null;
    };
    const ownerDisplay = resolveName(roadmap.ownerId, roadmap.ownerName);
    const engineerOwnerDisplay = resolveName(roadmap.engineerOwnerId, roadmap.engineerOwnerName);
    const projectOwnerDisplay = resolveName(roadmap.projectOwnerId, roadmap.projectOwnerName);
    const resolveAvatar = (id?: string, fallbackName?: string) => {
        const matchedById = id ? (members || []).find((m) => String(m.id) === String(id)) : undefined;
        if (matchedById?.avatarUrl) return matchedById.avatarUrl;
        if (!fallbackName) return undefined;
        return (members || []).find((m) => String(m.name || '').trim() === String(fallbackName).trim())?.avatarUrl;
    };
    const status = roadmap.status || 'Planning';
    const priority = roadmap.priority || 'Medium';
    const sc = statusColors[status] || statusColors['Planning'];
    const pc = priorityColors[priority] || priorityColors['Medium'];

    const formatDate = (dateStr?: string) => {
        if (!dateStr) return null;
        try {
            return format(new Date(dateStr), 'yyyy-MM-dd');
        } catch {
            return dateStr;
        }
    };

    return (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-6">
                    {/* Product Line */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <Layers size={12} />
                            {t('roadmap.drawer.productLine')}
                        </div>
                        <p className="text-sm text-gray-900 flex items-center gap-2">
                            {productLine?.logo_url ? (
                                <img src={productLine.logo_url} alt={productLine.name} className="w-5 h-5 object-contain rounded" />
                            ) : null}
                            {productLine?.name || roadmap.productLineName || '—'}
                        </p>
                    </div>

                    {/* Version */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <Hash size={12} />
                            {t('roadmap.drawer.version')}
                        </div>
                        <p className="text-sm text-gray-900 font-mono">{roadmap.version || '—'}</p>
                    </div>

                    {/* Status */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <Activity size={12} />
                            {t('roadmap.drawer.status')}
                        </div>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${sc.bg} ${sc.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                            {t(`roadmap.status.${status === 'In Progress' ? 'inProgress' : status === 'On Hold' ? 'onHold' : status.toLowerCase()}`)}
                        </span>
                    </div>

                    {/* Priority */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <Flag size={12} />
                            {t('roadmap.drawer.priority')}
                        </div>
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${pc.bg} ${pc.text}`}>
                            {t(`roadmap.priority.${priority.toLowerCase()}`)}
                        </span>
                    </div>

                    {/* Owner */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <User size={12} />
                            {t('roadmap.drawer.owner')}
                        </div>
                        <UserNameAvatar
                            name={ownerDisplay || '—'}
                            avatarUrl={resolveAvatar(roadmap.ownerId, roadmap.ownerName)}
                            avatarSize={22}
                        />
                    </div>

                    {/* Engineer Owner */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <User size={12} />
                            {t('roadmap.drawer.engineerOwner')}
                        </div>
                        <UserNameAvatar
                            name={engineerOwnerDisplay || '—'}
                            avatarUrl={resolveAvatar(roadmap.engineerOwnerId, roadmap.engineerOwnerName)}
                            avatarSize={22}
                        />
                    </div>

                    {/* Project Owner */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <User size={12} />
                            {t('roadmap.drawer.projectOwner')}
                        </div>
                        <UserNameAvatar
                            name={projectOwnerDisplay || '—'}
                            avatarUrl={resolveAvatar(roadmap.projectOwnerId, roadmap.projectOwnerName)}
                            avatarSize={22}
                        />
                    </div>

                    {/* Dates */}
                    <div>
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                            <Calendar size={12} />
                            {t('roadmap.drawer.startDate')} / {t('roadmap.drawer.endDate')}
                        </div>
                        <p className="text-sm text-gray-900">
                            {formatDate(roadmap.startDate) || '—'} ~ {formatDate(roadmap.endDate) || '—'}
                        </p>
                    </div>
                </div>

                {/* Tags — full width */}
                <div>
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                        <Tags size={12} />
                        {t('roadmap.drawer.tags')}
                    </div>
                    {roadmap.tags && roadmap.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                            {roadmap.tags.map((tag, idx) => (
                                <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                                    {tag}
                                </span>
                            ))}
                        </div>
                    ) : (
                        <span className="text-sm text-gray-400">—</span>
                    )}
                </div>

                {/* Description — full width, rich text */}
                <div>
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                        <FileText size={12} />
                        {t('roadmap.drawer.description')}
                    </div>
                    {roadmap.description ? (
                        <div
                            className="text-sm text-gray-800 prose prose-sm max-w-none border border-gray-100 rounded-lg p-3 bg-gray-50/50"
                            dangerouslySetInnerHTML={{ __html: roadmap.description }}
                        />
                    ) : (
                        <span className="text-sm text-gray-400">—</span>
                    )}
                </div>
            </div>
        </div>
    );
};

export default RoadmapOverviewReadonly;
