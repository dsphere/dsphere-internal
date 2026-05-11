import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../../contexts/useLanguage';
import { useAuth } from '../../../contexts/useAuth';
import { ProductRoadmap, ProductRequirement, RoadmapFeature, RoadmapIterationNode, RoadmapIterationsTreeResponse, SalesMember, ProductLine, RoadmapMeeting } from '../../../types';
import { api } from '../../../services/api';
import { X, Save, Trash2, Layout, CalendarDays, List, Paperclip, Book, MessageSquare, GitBranch, ArrowLeft, Pencil, Plus, Link2, Upload } from 'lucide-react';
import { useNotification } from '../../../contexts/useNotification';
import EmailVerificationDialog from '../../uicontrols/EmailVerificationDialog';
import RoadmapOverview from './modules/RoadmapOverview';
import RoadmapOverviewReadonly from './modules/RoadmapOverviewReadonly';
import RoadmapFeatures from './modules/RoadmapFeatures';
import RoadmapTimeline from './modules/RoadmapTimeline';
import RoadmapIterationsTree from './modules/RoadmapIterationsTree';
import RoadmapRequirementLinkDrawer from './modules/RoadmapRequirementLinkDrawer';
import RoadmapMeetings from './modules/RoadmapMeetings';
import RoadmapAttachments from './modules/RoadmapAttachments';
import RoadmapKnowledge from './modules/RoadmapKnowledge';
import RoadmapMeetingDrawer from './modules/RoadmapMeetingDrawer';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle, STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS } from '../../uicontrols/StandardDrawer';
import { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';

interface ProductRoadmapDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialRoadmap: ProductRoadmap | null;
    roadmapId?: string | null;
    onSave: (roadmap: Partial<ProductRoadmap>) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    isSaving: boolean;
    initialTab?: 'OVERVIEW' | 'FEATURES' | 'TIMELINE';
    members: SalesMember[];
    mode?: 'drawer' | 'page';
}

const ProductRoadmapDrawer: React.FC<ProductRoadmapDrawerProps> = ({
    isOpen,
    onClose,
    initialRoadmap,
    roadmapId = null,
    onSave,
    onDelete,
    isSaving,
    initialTab = 'OVERVIEW',
    members,
    mode = 'drawer'
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const { user } = useAuth();
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    
    const urlTab = searchParams.get('drawerTab') as 'OVERVIEW' | 'FEATURES' | 'TIMELINE' | 'ITERATIONS' | 'ATTACHMENTS' | 'KNOWLEDGE' | 'MEETINGS' | null;
    const activeTab = urlTab || (initialTab as any) || 'OVERVIEW';

    const setActiveTab = (tab: 'OVERVIEW' | 'FEATURES' | 'TIMELINE' | 'ITERATIONS' | 'ATTACHMENTS' | 'KNOWLEDGE' | 'MEETINGS') => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('drawerTab', tab);
            return newParams;
        }, { replace: true });
    };

    const [formData, setFormData] = useState<Partial<ProductRoadmap>>({});
    const [tagInput, setTagInput] = useState('');
    const [showDeleteVerification, setShowDeleteVerification] = useState(false);
    const [pendingDeleteMeetingId, setPendingDeleteMeetingId] = useState<string | null>(null);
    const [pendingUnlinkRequirementId, setPendingUnlinkRequirementId] = useState<string | null>(null);

    // Feature State
    const [features, setFeatures] = useState<RoadmapFeature[]>([]);
    const [loadingFeatures, setLoadingFeatures] = useState(false);
    const [requirements, setRequirements] = useState<ProductRequirement[]>([]);
    const [linkingRequirement, setLinkingRequirement] = useState(false);
    const [isRequirementLinkDrawerOpen, setIsRequirementLinkDrawerOpen] = useState(false);
    const [knowledgeOpenSignal, setKnowledgeOpenSignal] = useState(0);
    const [attachmentUploadSignal, setAttachmentUploadSignal] = useState(0);
    const [iterationsTree, setIterationsTree] = useState<RoadmapIterationNode[]>([]);
    const [loadingIterationsTree, setLoadingIterationsTree] = useState(false);

    // Meetings State
    const [meetings, setMeetings] = useState<RoadmapMeeting[]>([]);
    const [editingMeeting, setEditingMeeting] = useState<Partial<RoadmapMeeting> | null>(null);
    const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
    const [meetingsLoadedForRoadmapId, setMeetingsLoadedForRoadmapId] = useState<string | null>(null);
    const [iterationsLoadedForRoadmapId, setIterationsLoadedForRoadmapId] = useState<string | null>(null);

    // Product Lines
    const [productLines, setProductLines] = useState<ProductLine[]>([]);

    // Edit drawer state (page mode only)
    const [isEditDrawerOpen, setIsEditDrawerOpen] = useState(false);
    const [editDrawerSaving, setEditDrawerSaving] = useState(false);

    const timelineGroups = React.useMemo(() => {
        const groups: Record<string, RoadmapFeature[]> = {};
        const noDate: RoadmapFeature[] = [];

        features.forEach(f => {
            if (!f.targetDate) {
                noDate.push(f);
                return;
            }
            const date = new Date(f.targetDate);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            if (!groups[key]) groups[key] = [];
            groups[key].push(f);
        });

        const sorted = Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
        if (noDate.length > 0) {
            sorted.push(['Unscheduled', noDate]);
        }
        return sorted;
    }, [features]);

    const linkedRequirementIds = React.useMemo(
        () => features.map((item) => item.requirementId || item.id).filter(Boolean) as string[],
        [features]
    );
    
        useEffect(() => {
            loadProductLines();
            if (isOpen) {
                if (!urlTab) {
                     setSearchParams(prev => {
                        const newParams = new URLSearchParams(prev);
                        newParams.set('drawerTab', initialTab || 'OVERVIEW');
                        return newParams;
                    }, { replace: true });
                }

                if (initialRoadmap?.id) {
                    setMeetings([]);
                    setIterationsTree([]);
                    setMeetingsLoadedForRoadmapId(null);
                    setIterationsLoadedForRoadmapId(null);
                    // Refetch roadmap data to ensure we have latest attachments
                    api.getProductRoadmapById(initialRoadmap.id).then(roadmap => {
                        if (roadmap) {
                            setFormData({ ...roadmap });
                            loadFeatures(roadmap.id);
                        }
                    }).catch(error => {
                        console.error('Failed to fetch roadmap:', error);
                        // Fallback to initial data
                        setFormData({ ...initialRoadmap });
                        loadFeatures(initialRoadmap.id);
                    });
                } else if (roadmapId && roadmapId !== 'new') {
                    setMeetings([]);
                    setIterationsTree([]);
                    setMeetingsLoadedForRoadmapId(null);
                    setIterationsLoadedForRoadmapId(null);
                    api.getProductRoadmapById(roadmapId).then(roadmap => {
                        if (roadmap) {
                            setFormData({ ...roadmap });
                            loadFeatures(roadmap.id);
                        }
                    }).catch(error => {
                        console.error('Failed to fetch roadmap:', error);
                    });
                } else if (initialRoadmap) {
                    setMeetings([]);
                    setIterationsTree([]);
                    setMeetingsLoadedForRoadmapId(null);
                    setIterationsLoadedForRoadmapId(null);
                    setFormData({ ...initialRoadmap });
                    loadFeatures(initialRoadmap.id);
                } else {
                    setFormData({
                        status: 'Planning',
                        priority: 'Medium',
                        tags: [],
                        startDate: new Date().toISOString().split('T')[0],
                    });
                    setFeatures([]);
                    setMeetings([]);
                    setIterationsTree([]);
                    setMeetingsLoadedForRoadmapId(null);
                    setIterationsLoadedForRoadmapId(null);
                }
            } else {
                 // If closing and tab exists in URL, remove it
                 if (urlTab) {
                    setSearchParams(prev => {
                        const newParams = new URLSearchParams(prev);
                        newParams.delete('drawerTab');
                        return newParams;
                    }, { replace: true });
                 }
            }
        }, [isOpen, initialRoadmap, initialTab, roadmapId]); // Removed urlTab and setSearchParams from deps to avoid loops, or handle carefully

    const loadFeatures = async (roadmapId: string) => {
        setLoadingFeatures(true);
        try {
            const fetchedFeatures = await api.getRoadmapFeatures(roadmapId);
            setFeatures(fetchedFeatures);
        } catch (error) {
            console.error('Failed to load roadmap features:', error);
            showNotification(t('roadmap.features.loadError'), 'error');
            setFeatures([]);
        } finally {
            setLoadingFeatures(false);
        }
    };

    useEffect(() => {
        if (!formData.id || activeTab !== 'MEETINGS') return;
        if (meetingsLoadedForRoadmapId === formData.id) return;
        const loadMeetings = async () => {
            try {
                const meetingList = await api.getRoadmapMeetings(formData.id!);
                setMeetings(meetingList);
                setMeetingsLoadedForRoadmapId(formData.id!);
            } catch (e) {
                console.error(e);
            }
        };
        loadMeetings();
    }, [formData.id, activeTab, meetingsLoadedForRoadmapId]);

    useEffect(() => {
        if (!isRequirementLinkDrawerOpen) return;
        let mounted = true;
        const loadRequirements = async () => {
            try {
                const reqs = await api.getProductRequirements();
                if (mounted) setRequirements(reqs || []);
            } catch (error) {
                console.error('Failed to load product requirements:', error);
            }
        };
        loadRequirements();
        return () => { mounted = false; };
    }, [isRequirementLinkDrawerOpen]);

    useEffect(() => {
        if (!formData.id || activeTab !== 'ITERATIONS') return;
        if (iterationsLoadedForRoadmapId === formData.id) return;
        const loadIterationsTree = async () => {
            setLoadingIterationsTree(true);
            try {
                const response = await api.getRoadmapIterationsTree(formData.id!);
                const tree = (response as RoadmapIterationsTreeResponse)?.iterations || [];
                setIterationsTree(tree);
                setIterationsLoadedForRoadmapId(formData.id!);
            } catch (error) {
                console.error('Failed to load roadmap iterations tree:', error);
                showNotification(t('roadmap.iterations.loadError'), 'error');
                setIterationsTree([]);
            } finally {
                setLoadingIterationsTree(false);
            }
        };
        loadIterationsTree();
    }, [formData.id, activeTab, iterationsLoadedForRoadmapId]);

    const handleSaveMeeting = async () => {
        if (!editingMeeting?.title || !formData.id) {
            showNotification(t('roadmap.drawer.meetingRequired'), 'error');
            return;
        }

        try {
            const meetingData = { ...editingMeeting, roadmapId: formData.id };
            let saved;
            if (meetingData.id) {
                saved = await api.updateRoadmapMeeting(meetingData);
                setMeetings(prev => prev.map(m => m.id === saved.id ? saved : m));
                showNotification(t('roadmap.drawer.meetingUpdated'), 'success');
            } else {
                saved = await api.createRoadmapMeeting(meetingData);
                setMeetings(prev => [...prev, saved]);
                showNotification(t('roadmap.drawer.meetingAdded'), 'success');
            }
            setIsMeetingModalOpen(false);
            setEditingMeeting(null);
        } catch (error) {
            console.error(error);
            showNotification(t('roadmap.drawer.meetingSaveError'), 'error');
        }
    };

    const handleDeleteMeeting = (id: string) => {
        setPendingDeleteMeetingId(id);
    };

    const confirmDeleteMeeting = async () => {
        if (!pendingDeleteMeetingId) return;
        try {
            await api.deleteRoadmapMeeting(pendingDeleteMeetingId);
            setMeetings(prev => prev.filter(m => m.id !== pendingDeleteMeetingId));
            showNotification(t('roadmap.drawer.meetingDeleted'), 'success');
        } catch (error) {
            console.error(error);
            showNotification(t('roadmap.drawer.meetingDeleteError'), 'error');
        } finally {
            setPendingDeleteMeetingId(null);
        }
    };

    const handleNavigateIteration = (iteration: RoadmapIterationNode) => {
        navigate(`/rdprojects?tab=ITERATIONS&iterationId=${encodeURIComponent(iteration.id)}`);
    };

    const handleNavigateRDTask = (task: RoadmapIterationNode['rdTasks'][number]) => {
        navigate(`/rdprojects/tasks/${task.id}`);
    };

    const openRequirementLinkDrawer = () => {
        if (!formData.id) {
            showNotification(t('roadmap.drawer.addFeaturesNote'), 'warning');
            return;
        }
        setIsRequirementLinkDrawerOpen(true);
    };

    const loadProductLines = async () => {
        try {
            const lines = await api.getProductLines();
            setProductLines(lines);
        } catch (error) {
            console.error('Failed to load product lines', error);
        }
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleTagKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && tagInput.trim()) {
            e.preventDefault();
            if (!formData.tags?.includes(tagInput.trim())) {
                setFormData(prev => ({
                    ...prev,
                    tags: [...(prev.tags || []), tagInput.trim()]
                }));
            }
            setTagInput('');
        }
    };

    const removeTag = (tagToRemove: string) => {
        setFormData(prev => ({
            ...prev,
            tags: (prev.tags || []).filter(tag => tag !== tagToRemove)
        }));
    };

    const handleSave = () => {
        if (!formData.name) {
            showNotification(t('roadmap.drawer.nameRequired'), 'error');
            return;
        }
        onSave(formData);
    };

    const resolveRoadmapId = () => {
        if (formData.id) return formData.id;
        if (initialRoadmap?.id) return initialRoadmap.id;
        if (roadmapId && roadmapId !== 'new') return roadmapId;
        return null;
    };

    const handleRequestDelete = () => {
        const targetId = resolveRoadmapId();
        if (!targetId) {
            showNotification(t('roadmap.message.error'), 'error');
            return;
        }
        if (!user?.email) {
            showNotification(t('roadmap.settings.userEmailNotFound'), 'error');
            return;
        }
        setShowDeleteVerification(true);
    };

    const handleSendDeleteCode = async () => {
        const actionName = `Roadmap Deletion: ${formData.name || initialRoadmap?.name || resolveRoadmapId()}`;
        await api.sendActionCode(user!.email, actionName);
        showNotification(t('common.verification.codeSentToEmail'), 'success');
    };

    const handleVerifyAndDelete = async (code: string) => {
        const targetId = resolveRoadmapId();
        if (!targetId || !user?.email) {
            throw new Error('Missing roadmap id or user email');
        }
        await api.verifyActionCode(user.email, code);
        await onDelete(targetId);
        setShowDeleteVerification(false);
    };

    const handleEditDrawerSave = async () => {
        if (!formData.name) {
            showNotification(t('roadmap.drawer.nameRequired'), 'error');
            return;
        }
        setEditDrawerSaving(true);
        try {
            await onSave(formData);
            setIsEditDrawerOpen(false);
            if (formData.id) {
                const fresh = await api.getProductRoadmapById(formData.id);
                if (fresh) setFormData({ ...fresh });
            }
        } catch (error) {
            console.error('Failed to save roadmap from edit drawer', error);
        } finally {
            setEditDrawerSaving(false);
        }
    };

    const handleUnlinkRequirement = async (id: string) => {
        setPendingUnlinkRequirementId(id);
    };

    const confirmUnlinkRequirement = async () => {
        if (!pendingUnlinkRequirementId) return;
        try {
            await api.deleteRoadmapFeature(pendingUnlinkRequirementId);
            setFeatures(prev => prev.filter(f => f.id !== pendingUnlinkRequirementId));
            showNotification(t('roadmap.drawer.featureDeleted'), 'success');
        } catch (error) {
            console.error('Failed to unlink requirement:', error);
            showNotification(t('roadmap.drawer.featureDeleteError'), 'error');
        } finally {
            setPendingUnlinkRequirementId(null);
        }
    };

    const handleLinkRequirement = async (requirementIds: string[]) => {
        if (!formData.id) {
            showNotification(t('roadmap.drawer.addFeaturesNote'), 'warning');
            return;
        }
        if (!requirementIds || requirementIds.length === 0) return;

        setLinkingRequirement(true);
        try {
            const result = await api.bulkLinkRoadmapFeatures(formData.id, requirementIds);
            await loadFeatures(formData.id);
            const linkedCount = result?.linkedCount || 0;
            showNotification(
                linkedCount > 0
                    ? `${t('roadmap.drawer.requirementLinked')} (${linkedCount})`
                    : t('roadmap.drawer.requirementAlreadyLinked'),
                linkedCount > 0 ? 'success' : 'warning'
            );
        } catch (error) {
            console.error('Failed to link requirement:', error);
            showNotification(t('roadmap.drawer.requirementLinkError'), 'error');
        } finally {
            setLinkingRequirement(false);
        }
    };

    const handleBulkUnlinkRequirement = async (requirementIds: string[]) => {
        if (!formData.id) return;
        if (!requirementIds || requirementIds.length === 0) return;

        setLinkingRequirement(true);
        try {
            const result = await api.bulkUnlinkRoadmapFeatures(formData.id, requirementIds);
            await loadFeatures(formData.id);
            const count = result?.unlinkedCount || 0;
            showNotification(
                count > 0
                    ? `${t('roadmap.drawer.featureDeleted')} (${count})`
                    : t('roadmap.drawer.featureDeleteError'),
                count > 0 ? 'success' : 'warning'
            );
        } catch (error) {
            console.error('Failed to unlink requirements:', error);
            showNotification(t('roadmap.drawer.featureDeleteError'), 'error');
        } finally {
            setLinkingRequirement(false);
        }
    };



    if (!isOpen) return null;

    const isPageMode = mode === 'page';
    const hasExistingRoadmap = Boolean(formData.id || (roadmapId && roadmapId !== 'new') || initialRoadmap?.id);
    const tabItems = [
        { id: 'OVERVIEW', label: t('roadmap.drawer.tab.overview'), icon: <Layout size={16} /> },
        { id: 'FEATURES', label: t('roadmap.tab.productRequirements'), icon: <List size={16} /> },
        { id: 'ITERATIONS', label: t('roadmap.drawer.tab.iterations'), icon: <GitBranch size={16} /> },
        { id: 'TIMELINE', label: t('roadmap.drawer.tab.timeline'), icon: <CalendarDays size={16} /> },
        { id: 'MEETINGS', label: t('roadmap.drawer.tab.meetings'), icon: <MessageSquare size={16} /> },
        { id: 'ATTACHMENTS', label: t('roadmap.drawer.tab.attachments'), icon: <Paperclip size={16} /> },
        { id: 'KNOWLEDGE', label: t('roadmap.drawer.tab.knowledge'), icon: <Book size={16} /> },
    ];
    const activeTabMeta = tabItems.find(tab => tab.id === activeTab);
    const drawerHeaderTabItems = tabItems.map((tab) => ({
        id: tab.id,
        label: tab.label,
        icon: tab.icon,
        isActive: activeTab === tab.id,
        onClick: () => setActiveTab(tab.id as any),
    }));
    const drawerFooterDeleteAction =
        activeTab === 'OVERVIEW' && hasExistingRoadmap
            ? {
                id: 'delete-roadmap',
                label: t('common.delete'),
                onClick: handleRequestDelete,
                icon: <Trash2 size={16} />,
                variant: 'danger' as const,
            }
            : undefined;
    const drawerFooterRightActions =
        activeTab === 'OVERVIEW'
            ? [
                {
                    id: 'cancel',
                    label: t('roadmap.drawer.cancel'),
                    onClick: onClose,
                    variant: 'secondary' as const,
                },
                {
                    id: 'save',
                    label: isSaving ? t('roadmap.drawer.saving') : t('common.save'),
                    onClick: handleSave,
                    icon: isSaving
                        ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        : <Save size={16} />,
                    disabled: isSaving,
                    variant: 'primary' as const,
                },
            ]
            : undefined;

    if (!isPageMode) {
        return (
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={hasExistingRoadmap ? t('roadmap.drawer.editRoadmap') : t('roadmap.drawer.newRoadmap')}
                subtitle={formData.name || t('roadmap.tab.roadmap')}
                widthClass="w-full md:w-[85vw] md:min-w-[920px]"
                headerIcon={<Layout size={22} />}
                headerTabItems={drawerHeaderTabItems}
                footerDeleteAction={drawerFooterDeleteAction}
                footerRightActions={drawerFooterRightActions}
            >
                {activeTab === 'OVERVIEW' && (
                    <RoadmapOverview
                        formData={formData}
                        setFormData={setFormData}
                        productLines={productLines}
                        members={members}
                        handleInputChange={handleInputChange}
                        tagInput={tagInput}
                        setTagInput={setTagInput}
                        handleTagKeyDown={handleTagKeyDown}
                        removeTag={removeTag}
                    />
                )}

                {activeTab === 'FEATURES' && (
                    <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <StandardDrawerFormCardTitle icon={<List size={16} />}>
                            {t('roadmap.tab.productRequirements')}
                        </StandardDrawerFormCardTitle>
                        <RoadmapFeatures
                            features={features}
                            loadingFeatures={loadingFeatures}
                            initialRoadmap={initialRoadmap}
                            onUnlinkRequirement={handleUnlinkRequirement}
                            onOpenLinkDrawer={openRequirementLinkDrawer}
                            linkingRequirement={linkingRequirement}
                            showLinkButton
                        />
                    </StandardDrawerFormCard>
                )}

                {activeTab === 'TIMELINE' && (
                    <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <StandardDrawerFormCardTitle icon={<CalendarDays size={16} />}>
                            {t('roadmap.drawer.tab.timeline')}
                        </StandardDrawerFormCardTitle>
                        <RoadmapTimeline timelineGroups={timelineGroups} />
                    </StandardDrawerFormCard>
                )}

                {activeTab === 'ITERATIONS' && (
                    <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <StandardDrawerFormCardTitle icon={<GitBranch size={16} />}>
                            {t('roadmap.drawer.tab.iterations')}
                        </StandardDrawerFormCardTitle>
                        <RoadmapIterationsTree
                            loading={loadingIterationsTree}
                            iterations={iterationsTree}
                            onNavigateIteration={handleNavigateIteration}
                            onNavigateTask={handleNavigateRDTask}
                        />
                    </StandardDrawerFormCard>
                )}

                {activeTab === 'MEETINGS' && (
                    <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <StandardDrawerFormCardTitle icon={<MessageSquare size={16} />}>
                            {t('roadmap.drawer.tab.meetings')}
                        </StandardDrawerFormCardTitle>
                        <RoadmapMeetings
                            meetings={meetings}
                            setIsMeetingModalOpen={setIsMeetingModalOpen}
                            setEditingMeeting={setEditingMeeting}
                            handleDeleteMeeting={handleDeleteMeeting}
                            members={members}
                            showAddButton
                        />
                    </StandardDrawerFormCard>
                )}

                {activeTab === 'ATTACHMENTS' && (
                    <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <StandardDrawerFormCardTitle icon={<Paperclip size={16} />}>
                            {t('roadmap.drawer.tab.attachments')}
                        </StandardDrawerFormCardTitle>
                        <RoadmapAttachments
                            roadmapId={formData.id || null}
                            attachments={formData.attachments || []}
                            onAttachmentsChange={(attachments) => setFormData(prev => ({ ...prev, attachments }))}
                            showUploadButton
                            requestUploadSignal={attachmentUploadSignal}
                        />
                    </StandardDrawerFormCard>
                )}

                {activeTab === 'KNOWLEDGE' && (
                    <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <StandardDrawerFormCardTitle icon={<Book size={16} />}>
                            {t('roadmap.drawer.tab.knowledge')}
                        </StandardDrawerFormCardTitle>
                        <RoadmapKnowledge
                            roadmapId={formData.id || null}
                            knowledge={formData.roadmap_knowledge_urls || []}
                            onKnowledgeChange={(knowledge) => setFormData(prev => ({ ...prev, roadmap_knowledge_urls: knowledge }))}
                            showAddButton
                            openDrawerSignal={knowledgeOpenSignal}
                        />
                    </StandardDrawerFormCard>
                )}
            </StandardDrawer>
        );
    }

    return (
        <div className={isPageMode ? 'bg-white shadow-md overflow-hidden min-h-[600px] flex flex-col relative animate-fade-in [scrollbar-gutter:stable]' : 'fixed inset-0 z-50 overflow-hidden'}>
            {!isPageMode && <div className="absolute inset-0 bg-black/30 backdrop-blur-sm transition-opacity" onClick={onClose} />}
            <div className={isPageMode ? 'w-full flex-1 flex flex-col' : 'absolute inset-y-0 right-0 w-full max-w-6xl bg-white shadow-2xl transform transition-transform duration-300 flex flex-col'}>
                {/* Header */}
                <div className={isPageMode ? 'p-5 border-b border-gray-100 flex items-center justify-between gap-4 bg-white' : 'px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-blue-700 flex items-center justify-between z-10'}>
                    {isPageMode ? (
                        <>
                            <div className="flex items-center gap-4">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
                                >
                                    <ArrowLeft size={20} />
                                </button>
                                <div>
                                    <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                                        {hasExistingRoadmap ? t('roadmap.drawer.editRoadmap') : t('roadmap.drawer.newRoadmap')}
                                        <span className="text-gray-400 font-normal">/ {activeTabMeta?.label || t('roadmap.drawer.tab.overview')}</span>
                                    </h2>
                                    <p className="text-sm text-gray-500 mt-1">{formData.name || t('roadmap.tab.roadmap')}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                {hasExistingRoadmap && (
                                    <button
                                        type="button"
                                        onClick={() => setIsEditDrawerOpen(true)}
                                        className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} shrink-0`}
                                    >
                                        <Pencil size={16} />
                                        {t('common.edit')}
                                    </button>
                                )}
                                {activeTab === 'OVERVIEW' && !hasExistingRoadmap && (
                                    <button
                                        type="button"
                                        onClick={handleSave}
                                        disabled={isSaving}
                                        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium disabled:opacity-70 disabled:cursor-not-allowed"
                                    >
                                        {isSaving ? (
                                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                        ) : (
                                            <Save size={16} />
                                        )}
                                        {isSaving ? t('roadmap.drawer.saving') : t('common.save')}
                                    </button>
                                )}
                                {activeTab === 'MEETINGS' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEditingMeeting(null);
                                            setIsMeetingModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                                    >
                                        <Plus size={16} />
                                        {t('roadmap.meetings.add')}
                                    </button>
                                )}
                                {activeTab === 'KNOWLEDGE' && (
                                    <button
                                        type="button"
                                        onClick={() => setKnowledgeOpenSignal(prev => prev + 1)}
                                        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                                    >
                                        <Link2 size={16} />
                                        {t('roadmap.knowledge.add')}
                                    </button>
                                )}
                                {activeTab === 'ATTACHMENTS' && (
                                    <button
                                        type="button"
                                        onClick={() => setAttachmentUploadSignal(prev => prev + 1)}
                                        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                                    >
                                        <Upload size={16} />
                                        {t('roadmap.attachments.upload')}
                                    </button>
                                )}
                            </div>
                        </>
                    ) : (
                        <>
                            <h2 className="text-xl font-bold text-white flex items-center gap-2">
                                {initialRoadmap ? t('roadmap.drawer.editRoadmap') : t('roadmap.drawer.newRoadmap')}
                            </h2>
                            <button onClick={onClose} className="p-2 hover:bg-white/20 rounded-full text-white transition-colors">
                                <X size={20} />
                            </button>
                        </>
                    )}
                </div>

                {/* Tabs */}
                <div className={isPageMode ? 'flex border-b border-gray-200 px-2 overflow-x-auto bg-white' : 'px-6 border-b border-gray-100 flex gap-6 bg-white overflow-x-auto scrollbar-hide'}>
                    {tabItems.map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as any)}
                            className={`flex items-center gap-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${isPageMode ? 'px-6 py-4' : 'py-4'}
                                ${activeTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            {tab.icon}
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 bg-gray-50/50">
                    {activeTab === 'OVERVIEW' && (
                        isPageMode && hasExistingRoadmap ? (
                            <RoadmapOverviewReadonly roadmap={formData} productLines={productLines} members={members} />
                        ) : (
                            <RoadmapOverview
                                formData={formData}
                                setFormData={setFormData}
                                productLines={productLines}
                                members={members}
                                handleInputChange={handleInputChange}
                                tagInput={tagInput}
                                setTagInput={setTagInput}
                                handleTagKeyDown={handleTagKeyDown}
                                removeTag={removeTag}
                            />
                        )
                    )}

                    {activeTab === 'FEATURES' && (
                        <RoadmapFeatures
                            features={features}
                            loadingFeatures={loadingFeatures}
                            initialRoadmap={initialRoadmap}
                            onUnlinkRequirement={handleUnlinkRequirement}
                            onOpenLinkDrawer={openRequirementLinkDrawer}
                            linkingRequirement={linkingRequirement}
                            showLinkButton={!isPageMode}
                        />
                    )}

                    {activeTab === 'TIMELINE' && (
                        <RoadmapTimeline
                            timelineGroups={timelineGroups}
                        />
                    )}

                    {activeTab === 'ITERATIONS' && (
                        <RoadmapIterationsTree
                            loading={loadingIterationsTree}
                            iterations={iterationsTree}
                            onNavigateIteration={handleNavigateIteration}
                            onNavigateTask={handleNavigateRDTask}
                        />
                    )}

                    {activeTab === 'MEETINGS' && (
                        <RoadmapMeetings
                            meetings={meetings}
                            setIsMeetingModalOpen={setIsMeetingModalOpen}
                            setEditingMeeting={setEditingMeeting}
                            handleDeleteMeeting={handleDeleteMeeting}
                            members={members}
                            showAddButton={!isPageMode}
                        />
                    )}

                    {activeTab === 'ATTACHMENTS' && (
                        <RoadmapAttachments
                            roadmapId={formData.id || null}
                            attachments={formData.attachments || []}
                            onAttachmentsChange={(attachments) => setFormData(prev => ({ ...prev, attachments }))}
                            showUploadButton={!isPageMode}
                            requestUploadSignal={attachmentUploadSignal}
                        />
                    )}

                    {activeTab === 'KNOWLEDGE' && (
                        <RoadmapKnowledge
                            roadmapId={formData.id || null}
                            knowledge={formData.roadmap_knowledge_urls || []}
                            onKnowledgeChange={(knowledge) => setFormData(prev => ({ ...prev, roadmap_knowledge_urls: knowledge }))}
                            showAddButton={!isPageMode}
                            openDrawerSignal={knowledgeOpenSignal}
                        />
                    )}
                </div>

                {/* Footer - Only show on Overview tab */}
                {activeTab === 'OVERVIEW' && !isPageMode && (
                    <div className="p-6 border-t border-gray-100 bg-white flex justify-between items-center z-10">
                        <div>
                            {initialRoadmap && (
                                <button
                                    onClick={handleRequestDelete}
                                    className="text-red-500 hover:text-red-700 text-sm font-medium flex items-center gap-2 px-3 py-2 rounded hover:bg-red-50 transition-colors"
                                >
                                    <Trash2 size={16} /> {t('common.delete')}
                                </button>
                            )}
                        </div>
                        <div className="flex gap-3">
                            <button
                                onClick={onClose}
                                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors font-medium"
                            >
                                {t('roadmap.drawer.cancel')}
                            </button>
                            <button
                                onClick={handleSave}
                                disabled={isSaving}
                                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-lg shadow-blue-900/20 font-medium flex items-center gap-2 disabled:opacity-70"
                            >
                                {isSaving ? (
                                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                ) : (
                                    <Save size={18} />
                                )}
                                {isSaving ? t('roadmap.drawer.saving') : t('common.save')}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Edit drawer for page mode */}
            <StandardDrawer
                isOpen={isEditDrawerOpen}
                onClose={() => setIsEditDrawerOpen(false)}
                widthClass="w-full md:w-[85vw] md:min-w-[920px]"
                title={t('roadmap.drawer.editRoadmap')}
                subtitle={formData.name || t('roadmap.tab.roadmap')}
                headerIcon={<Layout size={22} />}
                footerDeleteAction={
                    hasExistingRoadmap
                        ? {
                              id: 'delete',
                              label: t('common.delete'),
                              onClick: handleRequestDelete,
                              icon: <Trash2 size={16} />,
                              disabled: editDrawerSaving,
                              variant: 'danger'
                          }
                        : undefined
                }
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('roadmap.drawer.cancel'),
                        onClick: () => setIsEditDrawerOpen(false),
                        disabled: editDrawerSaving,
                        variant: 'secondary'
                    },
                    {
                        id: 'save',
                        label: editDrawerSaving ? t('roadmap.drawer.saving') : t('common.save'),
                        onClick: handleEditDrawerSave,
                        icon: <Save size={16} />,
                        disabled: editDrawerSaving,
                        variant: 'primary'
                    }
                ]}
            >
                {isEditDrawerOpen && (
                    <RoadmapOverview
                        formData={formData}
                        setFormData={setFormData}
                        productLines={productLines}
                        members={members}
                        handleInputChange={handleInputChange}
                        tagInput={tagInput}
                        setTagInput={setTagInput}
                        handleTagKeyDown={handleTagKeyDown}
                        removeTag={removeTag}
                    />
                )}
            </StandardDrawer>

            <RoadmapRequirementLinkDrawer
                isOpen={isRequirementLinkDrawerOpen}
                requirements={requirements}
                linkedRequirementIds={linkedRequirementIds}
                linkingRequirement={linkingRequirement}
                onClose={() => setIsRequirementLinkDrawerOpen(false)}
                onConfirmLink={handleLinkRequirement}
                onConfirmUnlink={handleBulkUnlinkRequirement}
            />

            <RoadmapMeetingDrawer
                isOpen={isMeetingModalOpen}
                onClose={() => setIsMeetingModalOpen(false)}
                meeting={editingMeeting}
                setMeeting={setEditingMeeting}
                onSave={handleSaveMeeting}
                members={members}
            />

            <EmailVerificationDialog
                isOpen={showDeleteVerification}
                title={t('roadmap.drawer.deleteTitle')}
                message={t('roadmap.drawer.deleteConfirm')}
                userEmail={user?.email || ''}
                onSendCode={handleSendDeleteCode}
                onConfirm={handleVerifyAndDelete}
                onCancel={() => setShowDeleteVerification(false)}
            />
            <ConfirmDialog
                isOpen={Boolean(pendingDeleteMeetingId)}
                title={t('roadmap.drawer.confirmDeleteMeetingTitle') || t('roadmap.drawer.deleteTitle')}
                message={t('roadmap.drawer.confirmDeleteMeeting')}
                onConfirm={confirmDeleteMeeting}
                onCancel={() => setPendingDeleteMeetingId(null)}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />
            <ConfirmDialog
                isOpen={Boolean(pendingUnlinkRequirementId)}
                title={t('roadmap.drawer.confirmDeleteFeatureTitle') || t('roadmap.drawer.deleteTitle')}
                message={t('roadmap.drawer.confirmDeleteFeature')}
                onConfirm={confirmUnlinkRequirement}
                onCancel={() => setPendingUnlinkRequirementId(null)}
                variant="danger"
                confirmText={t('common.confirm')}
                cancelText={t('common.cancel')}
            />
        </div>
    );
};

export default ProductRoadmapDrawer;
