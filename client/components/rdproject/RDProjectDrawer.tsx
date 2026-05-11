import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { RDProject, RDProjectWeeklyReport, RDTask, SalesMember, Customer, CustomerStatus, ProductLine } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { FolderKanban, Target, Calendar, User, AlignLeft, Flag, CheckCircle2, Circle, Clock, AlertCircle, Trash2, Plus, ChevronDown, Save, Pencil, BarChart3, Users } from 'lucide-react';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { hasApiPermission } from '../../utils/accessControl';
// Import UI Controls
import RichTextEditor from '../uicontrols/RichTextEditor';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import DatePicker from '../uicontrols/DatePicker';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { StandardDrawer } from '../uicontrols';
// Import Tab Components
import RDProjectDashboard from './RDProjectDashboard';
import RDProjectOverview from './RDProjectOverview';
import RDProjectWeeklyReportsTab from './RDProjectWeeklyReportsTab';

interface RDProjectDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialProject: RDProject | null;
    onSave: (project: Partial<RDProject>) => void;
    onDelete?: (id: string) => void;
    isSaving?: boolean;
    initialTab?: 'DASHBOARD' | 'OVERVIEW' | 'WEEKLY_REPORTS';
    members: SalesMember[];
}

const RDProjectDrawer: React.FC<RDProjectDrawerProps> = ({
    isOpen,
    onClose,
    initialProject,
    onSave,
    onDelete,
    isSaving = false,
    initialTab = 'OVERVIEW',
    members
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showError, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    
    const rawUrlTab = searchParams.get('projectTab');
    const normalizeTab = (tab: string | null | undefined): 'DASHBOARD' | 'OVERVIEW' | 'WEEKLY_REPORTS' => {
        if (tab === 'DASHBOARD' || tab === 'OVERVIEW' || tab === 'WEEKLY_REPORTS') return tab;
        // Backward compatibility: old TASKS tab now redirects to OVERVIEW
        if (tab === 'TASKS') return 'OVERVIEW';
        return 'OVERVIEW';
    };
    const activeTab = normalizeTab(rawUrlTab || initialTab || 'OVERVIEW');
    const urlTab = rawUrlTab ? normalizeTab(rawUrlTab) : null;

    const setActiveTab = (tab: 'DASHBOARD' | 'OVERVIEW' | 'WEEKLY_REPORTS') => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('projectTab', tab);
            return newParams;
        }, { replace: true });
    };

    const canDeleteRdProject = hasApiPermission(user, 'RD_PROJECTS', 'DELETE');

    // Form State
    const [formData, setFormData] = useState<Partial<RDProject>>({
        name: '',
        description: '',
        status: 'Planning',
        priority: 'Medium',
        startDate: '',
        targetDate: '',
        teamLeadId: '',
        members: [],
        customerIds: [],
        tags: [],
        progress: 0,
        productLineId: ''
    });

    // Task State
    const [tasks, setTasks] = useState<RDTask[]>([]);
    const [loadingTasks, setLoadingTasks] = useState(false);

    const [customers, setCustomers] = useState<Customer[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [weeklyReports, setWeeklyReports] = useState<RDProjectWeeklyReport[]>([]);
    const [loadingWeeklyReports, setLoadingWeeklyReports] = useState(false);

    const [isEditing, setIsEditing] = useState(true);

    const customersLoadedRef = useRef(false);

    useEffect(() => {
        setIsEditing(true);
    }, [initialProject, isOpen]);

    // Sync initialTab to URL when opening, and clear when closing
    useEffect(() => {
        if (isOpen && !urlTab) {
            // If opening and no tab in URL, set it
            setSearchParams(prev => {
                const newParams = new URLSearchParams(prev);
                newParams.set('projectTab', initialTab || 'OVERVIEW');
                return newParams;
            }, { replace: true });
        } else if (!isOpen && urlTab) {
            // If closing and tab exists in URL, remove it
            setSearchParams(prev => {
                const newParams = new URLSearchParams(prev);
                newParams.delete('projectTab');
                return newParams;
            }, { replace: true });
        }
    }, [isOpen, initialTab, urlTab, setSearchParams]);

    const loadProductLines = async () => {
        try {
            const lines = await api.getProductLines();
            setProductLines(Array.isArray(lines) ? lines : []);
        } catch (e) {
            console.error('Failed to load product lines', e);
        }
    };

    const loadTasks = useCallback(async (projectId: string) => {
        try {
            setLoadingTasks(true);
            const response = await api.getRDProjectTasks(projectId);
            const tasksArray = response?.data || [];
            setTasks(tasksArray);
        } catch (e) {
            console.error('RDProjectDrawer - Failed to load tasks', e);
            setTasks([]);
        } finally {
            setLoadingTasks(false);
        }
    }, []);

    const loadWeeklyReports = useCallback(async (projectId: string) => {
        try {
            setLoadingWeeklyReports(true);
            const rows = await api.getRDProjectWeeklyReports(projectId);
            setWeeklyReports(Array.isArray(rows) ? rows : []);
        } catch (e) {
            console.error('Failed to load weekly reports', e);
            setWeeklyReports([]);
        } finally {
            setLoadingWeeklyReports(false);
        }
    }, []);

    const loadCustomers = async () => {
        try {
            const fetchedCustomers = await api.getCustomerDirectory();
            setCustomers(
                Array.isArray(fetchedCustomers)
                    ? fetchedCustomers.map((c) => ({
                        id: String(c.id || ''),
                        companyName: String(c.companyName || ''),
                        shortName: c.shortName || '',
                        logo: c.logo || '',
                        industry: '',
                        status: CustomerStatus.New,
                        addresses: [],
                        website: '',
                        contacts: [],
                        interactions: [],
                        tags: []
                    }))
                    : []
            );
        } catch (e) {
            console.error('Failed to load customers', e);
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        if (initialProject) {
            setFormData({
                id: initialProject.id,
                name: initialProject.name,
                description: initialProject.description || '',
                status: (initialProject.status || '').replace(/_/g, ' ') as RDProject['status'],
                priority: initialProject.priority,
                startDate: initialProject.startDate ? String(initialProject.startDate).split('T')[0] : '',
                targetDate: initialProject.targetDate ? String(initialProject.targetDate).split('T')[0] : '',
                teamLeadId: initialProject.teamLeadId || '',
                members: initialProject.members || [],
                customerIds: initialProject.customerIds || [],
                tags: initialProject.tags || [],
                progress: initialProject.progress || 0,
                productLineId: initialProject.productLineId || ''
            });
        } else {
            // Reset for new project
            setFormData({
                name: '',
                description: '',
                status: 'Planning',
                priority: 'Medium',
                startDate: new Date().toISOString().split('T')[0],
                targetDate: '',
                teamLeadId: '',
                members: [],
                customerIds: [],
                tags: [],
                progress: 0,
                productLineId: ''
            });
            setTasks([]);
            setWeeklyReports([]);
        }
    }, [initialProject, isOpen]);

    useEffect(() => {
        if (!isOpen || !initialProject?.id || activeTab !== 'DASHBOARD') return;
        void loadTasks(initialProject.id);
    }, [isOpen, initialProject?.id, activeTab, loadTasks]);

    useEffect(() => {
        if (!isOpen || !initialProject?.id || activeTab !== 'WEEKLY_REPORTS') return;
        void loadWeeklyReports(initialProject.id);
    }, [isOpen, initialProject?.id, activeTab, loadWeeklyReports]);

    useEffect(() => {
        if (!isOpen || customersLoadedRef.current) return;
        customersLoadedRef.current = true;
        void loadCustomers();
    }, [isOpen]);

    useEffect(() => {
        void loadProductLines();
    }, []);

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleMembersChange = (memberIds: string[]) => {
        setFormData(prev => ({ ...prev, members: memberIds }));
    };

    const handleSubmit = (e?: React.FormEvent | React.MouseEvent) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        reportUsage('RD_PROJECTS', initialProject ? 'edit' : 'create');
        onSave(formData);
    };

    const handleAddTask = async (taskData: { title: string; assignedTo: string; dueDate: string; priority: RDTask['priority'] }) => {
        if (!initialProject) return;

        try {
            const fullTaskData: Partial<RDTask> = {
                projectId: initialProject.id,
                ...taskData,
                status: 'New'
            };

            const createdTask = await api.createRDTask(fullTaskData);
            reportUsage('RD_PROJECTS', 'task_create');
            setTasks(prev => [createdTask, ...prev]);
        } catch (e) {
            console.error('Failed to create task', e);
            showError('Failed to create task');
        }
    };

    const handleDeleteTask = async (taskId: string) => {
        showDialog(
            t('rdtask.drawer.deleteTitle') || 'Delete Task',
            t('rdtask.drawer.deleteConfirm'),
            'danger',
            async () => {
                try {
                    await api.deleteRDTask(taskId);
                    const updatedTasks = tasks.filter(t => t.id !== taskId);
                    setTasks(updatedTasks);
                } catch (e) {
                    console.error('Failed to delete task', e);
                }
                closeDialog();
            }
        );
    };



    const handleDeleteProject = () => {
        if (initialProject && onDelete) {
            // Email verification is now handled by the parent component
            onDelete(initialProject.id);
        }
    };

    const drawerTitle = initialProject ? t('rdproject.drawer.editProject') : t('rdproject.drawer.newProject');
    const drawerSubtitle = initialProject
        ? `ID: ${initialProject.id}`
        : t('rdproject.drawer.descriptionPlaceholder');

    return (
        <div className="rd-project-drawer">
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={drawerTitle}
                subtitle={drawerSubtitle}
                widthClass="w-full md:w-[1000px]"
                headerIcon={<FolderKanban size={22} />}
                headerTabItems={
                    initialProject
                        ? [
                            {
                                id: 'DASHBOARD',
                                label: 'Dashboard',
                                icon: <BarChart3 size={16} />,
                                isActive: activeTab === 'DASHBOARD',
                                onClick: () => setActiveTab('DASHBOARD')
                            },
                            {
                                id: 'OVERVIEW',
                                label: 'Overview',
                                icon: <AlignLeft size={16} />,
                                isActive: activeTab === 'OVERVIEW',
                                onClick: () => setActiveTab('OVERVIEW')
                            },
                            {
                                id: 'WEEKLY_REPORTS',
                                label: 'Weekly Reports',
                                icon: <AlignLeft size={16} />,
                                badge: Array.isArray(weeklyReports) && weeklyReports.length > 0 ? weeklyReports.length : undefined,
                                isActive: activeTab === 'WEEKLY_REPORTS',
                                onClick: () => setActiveTab('WEEKLY_REPORTS')
                            }
                        ]
                        : undefined
                }
                footerDeleteAction={
                    initialProject && onDelete && isEditing && canDeleteRdProject
                        ? {
                            label: t('rdproject.drawer.delete'),
                            onClick: handleDeleteProject,
                            icon: <Trash2 size={18} />,
                            variant: 'danger'
                        }
                        : undefined
                }
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('rdproject.drawer.cancel'),
                        onClick: onClose,
                        variant: 'secondary'
                    },
                    ...(isEditing
                        ? [
                            {
                                id: 'save',
                                label: isSaving ? t('rdproject.drawer.saving') : t('rdproject.drawer.save'),
                                onClick: () => handleSubmit(),
                                disabled: isSaving,
                                icon: isSaving ? undefined : <Save size={18} />,
                                variant: 'primary' as const
                            }
                        ]
                        : [])
                ]}
            >
                {activeTab === 'DASHBOARD' ? (
                    <RDProjectDashboard
                        tasks={tasks}
                        loadingTasks={loadingTasks}
                    />
                ) : activeTab === 'OVERVIEW' ? (
                    <RDProjectOverview
                        formData={formData}
                        members={members}
                        customers={customers}
                        productLines={productLines}
                        isEditing={isEditing}
                        onInputChange={handleInputChange}
                        onFormDataChange={setFormData}
                        onMembersChange={handleMembersChange}
                        t={t}
                    />
                ) : activeTab === 'WEEKLY_REPORTS' ? (
                    <RDProjectWeeklyReportsTab
                        reports={weeklyReports}
                        loading={loadingWeeklyReports}
                    />
                ) : null}
            </StandardDrawer>

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default RDProjectDrawer;
