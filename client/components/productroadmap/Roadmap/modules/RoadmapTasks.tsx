import React, { useState } from 'react';
import { Calendar, CheckCircle2, Plus, Trash2, X, Edit2 } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapMeeting, SalesMember } from '../../../../types';
import MemberSingleSelect from '../../../uicontrols/MemberSingleSelect';
import DatePicker from '../../../uicontrols/DatePicker';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';

interface RoadmapTasksProps {
    tasks: any[];
    taskInput: Partial<any>;
    setTaskInput: React.Dispatch<React.SetStateAction<Partial<any>>>;
    handleAddTask: () => void;
    handleDeleteTask: (taskId: string) => void;
    handleToggleTaskStatus: (taskId: string, currentStatus: string) => void;
    members: SalesMember[];
}

const RoadmapTasks: React.FC<RoadmapTasksProps> = ({
    tasks,
    taskInput,
    setTaskInput,
    handleAddTask,
    handleDeleteTask,
    handleToggleTaskStatus,
    members
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [editingTask, setEditingTask] = useState<any | null>(null);

    const handleOpenDrawer = (task?: any) => {
        if (task) {
            setEditingTask(task);
            setTaskInput({
                id: task.id,
                title: task.title,
                assignedTo: task.assignedTo,
                assigneeName: task.assigneeName,
                dueDate: task.dueDate
            });
        } else {
            setEditingTask(null);
            setTaskInput({});
        }
        setIsDrawerOpen(true);
    };

    const handleSaveTask = () => {
        handleAddTask();
        setIsDrawerOpen(false);
        setEditingTask(null);
        setTaskInput({});
    };

    const handleCloseDrawer = () => {
        setIsDrawerOpen(false);
        setEditingTask(null);
        setTaskInput({});
    };

    return (
        <>
            <div className="space-y-6 animate-fade-in">
                <div className="flex justify-between items-center">
                    <h3 className="text-lg font-medium text-gray-800">{t('roadmap.drawer.tab.tasks')}</h3>
                    <button
                        onClick={() => handleOpenDrawer()}
                        className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                    >
                        <Plus size={16} /> {t('roadmap.tasks.add')}
                    </button>
                </div>

                {tasks.length === 0 ? (
                    <div className="text-center py-12 bg-white rounded-lg border border-dashed border-gray-300">
                        <CheckCircle2 size={32} className="mx-auto text-gray-300 mb-2" />
                        <p className="text-gray-500">{t('roadmap.tasks.noTasks')}</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {tasks.map(task => (
                            <div key={task.id} className={`flex items-center justify-between p-3 bg-white border border-gray-200 rounded-lg hover:shadow-sm transition-shadow group ${task.status === 'Completed' ? 'opacity-60' : ''}`}>
                                <div className="flex items-center gap-3">
                                    <button
                                        onClick={() => handleToggleTaskStatus(task.id, task.status)}
                                        className={`transition-colors ${task.status === 'Completed' ? 'text-green-600' : 'text-gray-400 hover:text-blue-600'}`}
                                    >
                                        <CheckCircle2 size={20} fill={task.status === 'Completed' ? 'currentColor' : 'none'} />
                                    </button>
                                    <div>
                                        <div className={`font-medium ${task.status === 'Completed' ? 'text-gray-500 line-through' : 'text-gray-800'}`}>{task.title}</div>
                                        <div className="flex gap-3 text-xs text-gray-500 mt-1">
                                            {task.assigneeName && (
                                                <span className="inline-flex items-center bg-gray-100 px-2 py-0.5 rounded-full">
                                                    <UserNameAvatar name={task.assigneeName} avatarSize={16} textClassName="text-xs text-gray-500" />
                                                </span>
                                            )}
                                            {task.dueDate && (
                                                <span className="flex items-center gap-1 bg-gray-100 px-2 py-0.5 rounded-full">
                                                    <Calendar size={10} /> {new Date(task.dueDate).toISOString().split('T')[0]}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button
                                        onClick={() => handleOpenDrawer(task)}
                                        className="flex items-center gap-1 px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                    >
                                        <Edit2 size={14} />
                                        <span>{t('roadmap.common.edit')}</span>
                                    </button>
                                    <button
                                        onClick={() => handleDeleteTask(task.id)}
                                        className="flex items-center gap-1 px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded transition-colors"
                                    >
                                        <Trash2 size={14} />
                                        <span>{t('roadmap.common.delete')}</span>
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Task Drawer */}
            {isDrawerOpen && (
                <>
                    {/* Backdrop */}
                    <div
                        className="fixed inset-0 bg-black/30 z-[70] transition-opacity"
                        onClick={handleCloseDrawer}
                    />

                    {/* Drawer */}
                    <div className="fixed right-0 top-0 h-full w-full max-w-2xl bg-white shadow-2xl z-[71] transform transition-transform flex flex-col">
                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-blue-600 to-blue-700">
                            <h2 className="text-xl font-bold text-white">
                                {editingTask ? t('roadmap.tasks.edit') : t('roadmap.tasks.add')}
                            </h2>
                            <button
                                onClick={handleCloseDrawer}
                                className="p-2 hover:bg-white/10 rounded-lg transition-colors text-white"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="flex-1 overflow-y-auto p-6">
                            <div className="space-y-5">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.tasks.title')}
                                    </label>
                                    <input
                                        type="text"
                                        placeholder={t('roadmap.tasks.title')}
                                        value={taskInput.title || ''}
                                        onChange={e => setTaskInput(prev => ({ ...prev, title: e.target.value }))}
                                        className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.tasks.assignee')}
                                    </label>
                                    <MemberSingleSelect
                                        members={members}
                                        selectedId={taskInput.assignedTo}
                                        onChange={(selectedId) => {
                                            const member = members.find(m => m.id === selectedId);
                                            setTaskInput(prev => ({
                                                ...prev,
                                                assignedTo: selectedId as string,
                                                assigneeName: member?.name
                                            }));
                                        }}
                                        placeholder={t('roadmap.tasks.assignee')}
                                    />
                                </div>

                                <DatePicker
                                    label={t('roadmap.tasks.dueDate')}
                                    value={taskInput.dueDate || ''}
                                    onChange={(value) => setTaskInput(prev => ({ ...prev, dueDate: value }))}
                                    placeholder={t('roadmap.drawer.selectDate')}
                                />
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end gap-3">
                            <button
                                onClick={handleCloseDrawer}
                                className="px-5 py-2.5 text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg transition-colors font-medium"
                            >
                                {t('roadmap.common.cancel')}
                            </button>
                            <button
                                onClick={handleSaveTask}
                                disabled={!taskInput.title}
                                className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium shadow-sm"
                            >
                                {editingTask ? t('roadmap.tasks.update') : t('roadmap.tasks.add')}
                            </button>
                        </div>
                    </div>
                </>
            )}
        </>
    );
};

export default RoadmapTasks;
