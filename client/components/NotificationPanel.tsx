import React, { useState, useEffect } from 'react';
import { Bell, Check, Trash2, CheckCheck } from 'lucide-react';
import { api } from '../services/api';
import { formatDistanceToNow } from 'date-fns';
import { useLanguage } from '../contexts/useLanguage';
import { useNavigate } from 'react-router-dom';
import StandardDrawer from './uicontrols/StandardDrawer';

interface Notification {
    id: number;
    type: string;
    title: string;
    message: string;
    link: string | null;
    metadata: any;
    is_read: boolean;
    read_at: string | null;
    created_at: string;
}

const getMetadataField = (metadata: unknown, key: string): string => {
    if (!metadata || typeof metadata !== 'object') return '';
    const value = (metadata as Record<string, unknown>)[key];
    return value == null ? '' : String(value).trim();
};

const renderTodoNotificationMessage = (notification: Notification): React.ReactNode | null => {
    const action = getMetadataField(notification.metadata, 'action');
    if (action !== 'todo_followup' && action !== 'todo_completed') return null;
    const actorName = getMetadataField(notification.metadata, 'actor_name') || '系统';
    const projectName = getMetadataField(notification.metadata, 'project_name') || '未命名项目';
    const todoTitle = getMetadataField(notification.metadata, 'todo_title') || '未命名待办';
    if (action === 'todo_followup') {
        const followupContent = getMetadataField(notification.metadata, 'followup_content');
        return (
            <>
                <strong> {actorName} </strong>
                <span> 在项目 </span>
                <strong> {projectName} </strong>
                <span> 中跟进了待办 </span>
                <strong> {todoTitle} </strong>
                <span> ："{followupContent}"</span>
            </>
        );
    }
    return (
        <>
            <strong> {actorName} </strong>
            <span> 完成了项目 </span>
            <strong> {projectName} </strong>
            <span> 的待办事项 </span>
            <strong> {todoTitle} </strong>
        </>
    );
};

const getAssignedByName = (metadata: unknown): string => {
    if (!metadata || typeof metadata !== 'object') return '';
    const candidate = (metadata as { assigned_by_name?: unknown }).assigned_by_name;
    return typeof candidate === 'string' ? candidate.trim() : '';
};

interface NotificationPanelProps {
    isOpen: boolean;
    onClose: () => void;
    onNotificationCountChange: (count: number) => void;
}

const NotificationPanel: React.FC<NotificationPanelProps> = ({ isOpen, onClose, onNotificationCountChange }) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [loading, setLoading] = useState(false);
    const [filter, setFilter] = useState<'all' | 'unread'>('unread');

    const loadNotifications = async () => {
        try {
            setLoading(true);
            const data = await api.getNotifications(filter === 'unread');
            setNotifications(data);

            // Update unread count
            const unreadCount = data.filter(n => !n.is_read).length;
            onNotificationCountChange(unreadCount);
        } catch (error) {
            console.error('Failed to load notifications:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isOpen) {
            loadNotifications();
        }
    }, [isOpen, filter]);

    const handleMarkAsRead = async (id: number) => {
        try {
            await api.markNotificationAsRead(id);
            setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n));

            // Update unread count
            const unreadCount = notifications.filter(n => !n.is_read && n.id !== id).length;
            onNotificationCountChange(unreadCount);
        } catch (error) {
            console.error('Failed to mark notification as read:', error);
        }
    };

    const handleMarkAllAsRead = async () => {
        try {
            await api.markAllNotificationsAsRead();
            setNotifications(prev => prev.map(n => ({ ...n, is_read: true, read_at: new Date().toISOString() })));
            onNotificationCountChange(0);
        } catch (error) {
            console.error('Failed to mark all as read:', error);
        }
    };

    const handleDelete = async (id: number) => {
        try {
            await api.deleteNotification(id);
            setNotifications(prev => prev.filter(n => n.id !== id));

            // Update unread count
            const deletedNotification = notifications.find(n => n.id === id);
            if (deletedNotification && !deletedNotification.is_read) {
                const unreadCount = notifications.filter(n => !n.is_read && n.id !== id).length;
                onNotificationCountChange(unreadCount);
            }
        } catch (error) {
            console.error('Failed to delete notification:', error);
        }
    };

    const handleDeleteAll = async () => {
        try {
            await api.deleteAllNotifications();
            setNotifications([]);
            onNotificationCountChange(0);
        } catch (error) {
            console.error('Failed to delete all notifications:', error);
        }
    };

    const resolveNotificationDestination = async (notification: Notification): Promise<string | null> => {
        const metadata = (notification.metadata && typeof notification.metadata === 'object') ? notification.metadata : {};
        const getMeta = (key: string): string => {
            const value = (metadata as Record<string, unknown>)[key];
            return value === null || value === undefined ? '' : String(value);
        };

        // 1. Ticket → ticket detail
        const ticketId = getMeta('ticket_id');
        if (ticketId) {
            return `/tickets/${ticketId}`;
        }

        // 2. Requirement → product requirement
        const requirementId = getMeta('requirement_id') || getMeta('product_requirement_id');
        if (requirementId) {
            return `/product/requirements/${encodeURIComponent(requirementId)}?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS`;
        }

        // 3. Todo → sales project (待办 → 销售项目)
        const todoId = getMeta('todo_id');
        const salesProjectId = getMeta('sales_project_id');
        if (todoId && salesProjectId) {
            return `/salesprojects/${encodeURIComponent(salesProjectId)}?tab=TASKS&taskId=${encodeURIComponent(todoId)}`;
        }

        // 4. RD task → R&D workspace (研发任务 → 产研工作台，直接打开任务详情)
        const taskId = getMeta('task_id');
        if (taskId) {
            return `/rdprojects/tasks/${encodeURIComponent(taskId)}`;
        }

        // 5. Fallback: parse notification.link
        if (!notification.link) return null;

        try {
            const url = new URL(notification.link, window.location.origin);
            const pathname = url.pathname || '';
            const params = url.searchParams;

            if (pathname.startsWith('/salesprojects/')) {
                return `${pathname}${url.search || ''}`;
            }

            if (pathname.startsWith('/rdprojects/')) {
                return `${pathname}${url.search || ''}`;
            }

            const ticketIdFromLink = params.get('ticketId');
            if (ticketIdFromLink) {
                return `/tickets/${encodeURIComponent(ticketIdFromLink)}`;
            }

            const todoIdFromLink = params.get('todoId');
            if (todoIdFromLink && pathname.startsWith('/projects')) {
                return `/salesprojects?todoId=${encodeURIComponent(todoIdFromLink)}`;
            }

            const taskIdFromLink = params.get('taskId') || params.get('rdTaskId');
            if (taskIdFromLink) {
                if (pathname.startsWith('/rd-projects')) {
                    return `/rdprojects/tasks/${encodeURIComponent(taskIdFromLink)}`;
                }
            }

            const reqIdFromLink = params.get('requirementId') || params.get('productRequirementId');
            if (reqIdFromLink) {
                return `/product/requirements/${encodeURIComponent(reqIdFromLink)}?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS`;
            }

            if (pathname.startsWith('/tickets') || pathname.startsWith('/product')) {
                return `${pathname}${url.search || ''}`;
            }
        } catch (e) {
            console.error('Failed to parse notification link:', e);
        }

        return notification.link;
    };

    const handleNotificationClick = async (notification: Notification) => {
        // Mark as read if not already
        if (!notification.is_read) {
            await handleMarkAsRead(notification.id);
        }

        const destination = await resolveNotificationDestination(notification);
        if (destination) {
            navigate(destination);
        }
        onClose();
    };

    const getNotificationIcon = (type: string) => {
        switch (type) {
            case 'task_assigned':
                return '📋';
            case 'task_deadline_risk':
            case 'task_deadline_risk_digest':
                return '⏰';
            case 'success':
                return '✅';
            case 'warning':
                return '⚠️';
            case 'error':
                return '❌';
            default:
                return 'ℹ️';
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('notifications.title') || 'Notifications'}
            widthClass="MiddleDrawerWidth"
            headerIcon={<Bell size={20} />}
            headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
            zIndexClass="z-50"
        >
                <div className="px-6 py-3 border-b border-gray-100 flex items-center gap-2">
                    <button
                        onClick={() => setFilter('all')}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filter === 'all'
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                            }`}
                    >
                        {t('notifications.filter.all')}
                    </button>
                    <button
                        onClick={() => setFilter('unread')}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filter === 'unread'
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                            }`}
                    >
                        {t('notifications.filter.unread')}
                    </button>
                    <div className="flex-1" />
                    {notifications.some(n => !n.is_read) && (
                        <button
                            onClick={handleMarkAllAsRead}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium text-blue-600 hover:bg-blue-50 transition-colors flex items-center gap-1.5"
                        >
                            <CheckCheck size={14} />
                            {t('notifications.markAllRead')}
                        </button>
                    )}
                    {notifications.length > 0 && (
                        <button
                            onClick={handleDeleteAll}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 transition-colors flex items-center gap-1.5"
                        >
                            <Trash2 size={14} />
                            {t('notifications.clearAll') || 'Clear All'}
                        </button>
                    )}
                </div>
                <div className="flex-1 overflow-y-auto p-4 bg-gray-50/50">
                    {loading ? (
                        <div className="flex items-center justify-center h-full text-gray-400">
                            <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full"></div>
                        </div>
                    ) : notifications.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-gray-400">
                            <Bell size={48} className="mb-2 opacity-50" />
                            <p className="text-sm">{t('notifications.empty')}</p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {notifications.map((notification) => {
                                const hasNavigable = !!(notification.link
                                    || getMetadataField(notification.metadata, 'task_id')
                                    || getMetadataField(notification.metadata, 'todo_id')
                                    || getMetadataField(notification.metadata, 'ticket_id')
                                    || getMetadataField(notification.metadata, 'requirement_id'));
                                return (
                                <div
                                    key={notification.id}
                                    onClick={() => hasNavigable && handleNotificationClick(notification)}
                                    className={`bg-white rounded-lg p-4 border transition-all ${hasNavigable ? 'cursor-pointer hover:shadow-md hover:border-blue-300' : 'hover:shadow-md'
                                        } ${notification.is_read
                                            ? 'border-gray-200'
                                            : 'border-blue-200 bg-blue-50/30'
                                        }`}
                                >
                                    <div className="flex items-start gap-3">
                                        <div className="text-2xl shrink-0 mt-1">
                                            {getNotificationIcon(notification.type)}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-2">
                                                <h3 className="font-semibold text-gray-800 text-sm">
                                                    {notification.title}
                                                </h3>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    {!notification.is_read && (
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleMarkAsRead(notification.id);
                                                            }}
                                                            className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-md transition-colors"
                                                            title={t('notifications.markAsRead')}
                                                        >
                                                            <Check size={16} />
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleDelete(notification.id);
                                                        }}
                                                        className="p-1.5 text-red-600 hover:bg-red-100 rounded-md transition-colors"
                                                        title={t('notifications.delete')}
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </div>
                                            <p className="text-sm text-gray-600 mt-1">
                                                {renderTodoNotificationMessage(notification) || notification.message}
                                            </p>
                                            {getMetadataField(notification.metadata, 'sales_project_name') && (
                                                <p className="text-xs text-blue-600 mt-1 font-medium">
                                                    {t('notifications.salesProject') || '销售项目'}：{getMetadataField(notification.metadata, 'sales_project_name')}
                                                </p>
                                            )}
                                            {getAssignedByName(notification.metadata) && (
                                                <p className="text-xs text-gray-500 mt-1">
                                                    {(t('notifications.assignedBy') || 'Assigned by')}: {getAssignedByName(notification.metadata)}
                                                </p>
                                            )}
                                            <p className="text-xs text-gray-400 mt-2">
                                                {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                );
                            })}
                        </div>
                    )}
                </div>
        </StandardDrawer>
    );
};

export default NotificationPanel;
