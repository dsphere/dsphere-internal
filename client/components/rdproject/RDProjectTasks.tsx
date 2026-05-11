import React, { useState } from 'react';
import { RDTask, SalesMember } from '../../types';
import { Target, Clock, CheckCircle2, Trash2, Plus } from 'lucide-react';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import DatePicker from '../uicontrols/DatePicker';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

interface RDProjectTasksProps {
    tasks: RDTask[];
    members: SalesMember[];
    projectMembers: string[];
    teamLeadId: string;
    loadingTasks: boolean;
    onAddTask: (taskData: {
        title: string;
        assignedTo: string;
        dueDate: string;
        priority: RDTask['priority'];
    }) => void;
    onUpdateTaskStatus: (taskId: string, status: RDTask['status']) => void;
    onDeleteTask: (taskId: string) => void;
    t: (key: string) => string;
}

const RDProjectTasks: React.FC<RDProjectTasksProps> = ({
    tasks,
    members,
    projectMembers,
    teamLeadId,
    loadingTasks,
    onAddTask,
    onUpdateTaskStatus,
    onDeleteTask,
    t
}) => {
    const [newTaskTitle, setNewTaskTitle] = useState('');
    const [newTaskAssignee, setNewTaskAssignee] = useState('');
    const [newTaskDueDate, setNewTaskDueDate] = useState('');
    const [newTaskPriority, setNewTaskPriority] = useState<RDTask['priority']>('Medium');

    const handleAddTask = () => {
        if (!newTaskTitle.trim()) return;

        onAddTask({
            title: newTaskTitle,
            assignedTo: newTaskAssignee,
            dueDate: newTaskDueDate,
            priority: newTaskPriority
        });

        // Reset form
        setNewTaskTitle('');
        setNewTaskAssignee('');
        setNewTaskDueDate('');
        setNewTaskPriority('Medium');
    };

    const teamMembers = members.filter(m =>
        projectMembers?.includes(m.id) || m.id === teamLeadId
    );

    // Format date to user-friendly format (e.g., "Feb 10, 2026")
    const formatDate = (dateString: string) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
    };

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            {/* Add New Task */}
            <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200">
                <h3 className="text-sm font-bold text-gray-700 mb-3">{t('rdtask.page.addTask')}</h3>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-4">
                        <input
                            type="text"
                            placeholder="Task title..."
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            value={newTaskTitle}
                            onChange={(e) => setNewTaskTitle(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && newTaskTitle.trim()) {
                                    handleAddTask();
                                }
                            }}
                        />
                    </div>
                    <div className="md:col-span-2">
                        <select
                            value={newTaskPriority}
                            onChange={(e) => setNewTaskPriority(e.target.value as RDTask['priority'])}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none bg-white"
                        >
                            <option value="Low">Low</option>
                            <option value="Medium">Medium</option>
                            <option value="High">High</option>
                            <option value="Critical">Critical</option>
                        </select>
                    </div>
                    <div className="md:col-span-3">
                        <MemberSingleSelect
                            members={teamMembers}
                            selectedId={newTaskAssignee}
                            onChange={(id) => setNewTaskAssignee(id ? String(id) : '')}
                            placeholder={t('rdtask.drawer.assignee.select')}
                            allowClear={true}
                        />
                    </div>
                    <div className="md:col-span-2">
                        <DatePicker
                            value={newTaskDueDate}
                            onChange={(date) => setNewTaskDueDate(date)}
                            placeholder="Due date"
                        />
                    </div>
                    <div className="md:col-span-1">
                        <button
                            onClick={handleAddTask}
                            disabled={!newTaskTitle.trim()}
                            className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            <Plus size={16} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Tasks List */}
            <div className="space-y-3">
                {loadingTasks ? (
                    <div className="text-center py-8 text-gray-500">{t('rdtask.page.loading')}</div>
                ) : tasks.length === 0 ? (
                    <div className="text-center py-12 bg-white rounded-xl border border-dashed border-gray-300 text-gray-500">
                        <Target size={32} className="mx-auto mb-2 opacity-50" />
                        <p>{t('rdtask.page.noTasks')}</p>
                    </div>
                ) : (
                    tasks.map(task => {
                        const isCompleted = ['Closed', 'Deployed', 'Online', 'Rejected'].includes(task.status);
                        const isOverdue = task.dueDate &&
                            new Date(task.dueDate) < new Date() &&
                            !isCompleted;
                        const assignedMember = members.find(m => String(m.id) === String(task.assignedTo));

                        return (
                            <div
                                key={task.id}
                                className="bg-white p-4 rounded-xl border border-gray-200 hover:border-blue-300 transition-colors flex items-center gap-4 group"
                            >
                                {/* Complete/Uncomplete Button */}
                                <button
                                    onClick={() => onUpdateTaskStatus(
                                        task.id,
                                        isCompleted ? 'New' : 'Closed'
                                    )}
                                    className={`shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${isCompleted
                                        ? 'bg-green-500 border-green-500 text-white'
                                        : 'border-gray-300 hover:border-blue-500 text-transparent'
                                        }`}
                                    title={isCompleted ? 'Mark as incomplete' : 'Mark as complete'}
                                >
                                    <CheckCircle2 size={14} />
                                </button>

                                {/* Task Info */}
                                <div className="flex-1 min-w-0">
                                    <div className={`font-medium ${isCompleted ? 'text-gray-400 line-through' : 'text-gray-800'
                                        }`}>
                                        {task.title}
                                    </div>
                                    <div className="flex items-center gap-3 mt-1 text-xs text-gray-500 flex-wrap">
                                        {/* Assignee */}
                                        {assignedMember ? (
                                            <span
                                                className="flex items-center bg-gray-50 border border-gray-200 pr-2 pl-0.5 py-0.5 rounded-full"
                                                title={assignedMember.name}
                                            >
                                                <UserNameAvatar
                                                    name={assignedMember.name}
                                                    avatarUrl={assignedMember.avatarUrl}
                                                    avatarSize={16}
                                                    className="min-w-0"
                                                    textClassName="text-xs font-medium text-gray-700 truncate max-w-[100px]"
                                                />
                                            </span>
                                        ) : task.assignedToName ? (
                                            <span className="flex items-center bg-gray-100 px-1.5 py-0.5 rounded">
                                                <UserNameAvatar
                                                    name={task.assignedToName}
                                                    avatarSize={16}
                                                    className="min-w-0"
                                                    textClassName="text-xs font-medium text-gray-700 truncate max-w-[100px]"
                                                />
                                            </span>
                                        ) : null}

                                        {/* Due Date */}
                                        {task.dueDate && (
                                            <span className={`flex items-center gap-1 px-1.5 py-0.5 rounded ${isOverdue
                                                ? 'bg-red-50 text-red-600 font-medium'
                                                : 'bg-gray-100'
                                                }`}>
                                                <Clock size={10} /> {formatDate(task.dueDate)}
                                            </span>
                                        )}

                                        {/* Priority */}
                                        <span className={`px-1.5 py-0.5 rounded font-medium ${task.priority === 'Critical' ? 'bg-red-100 text-red-700' :
                                            task.priority === 'High' ? 'bg-orange-100 text-orange-700' :
                                                task.priority === 'Medium' ? 'bg-blue-100 text-blue-700' :
                                                    'bg-gray-100 text-gray-700'
                                            }`}>
                                            {task.priority}
                                        </span>
                                    </div>
                                </div>

                                {/* Delete Button */}
                                <button
                                    onClick={() => onDeleteTask(task.id)}
                                    className="px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity"
                                    title="Delete task"
                                >
                                    <Trash2 size={14} />
                                    <span>Delete</span>
                                </button>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default RDProjectTasks;
