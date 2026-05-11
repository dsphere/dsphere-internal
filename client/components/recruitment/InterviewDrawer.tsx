import React, { useState, useEffect } from 'react';
import { Calendar, Clock, User, Plus, Trash2, Loader2, History, Pencil } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import { reportUsage } from '../../utils/reportUsage';
import DatePicker from '../uicontrols/DatePicker';
import StandardDrawer from '../uicontrols/StandardDrawer';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import { Member } from '../uicontrols/MemberMultiSelect';
import InterviewHistoryTab from './InterviewHistoryTab';

interface Interview {
    id?: number;
    candidateId: number;
    candidateName: string;
    interviewDate: string;
    interviewTime: string;
    type: 'Phone' | 'Video' | 'On-site';
    interviewer: string;
    interviewerIds?: number[];
    interviewerNames?: string[];
    status: 'Scheduled' | 'Completed' | 'Cancelled';
    feedback?: string;
    rating?: number;
    durationMinutes?: number;
    comments?: string;
}

interface InterviewDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    candidateId: number;
    candidateName: string;
    onSave?: () => void;
}

// Helper function to format interview type for display
const formatInterviewType = (type: string): string => {
    if (type === 'On-site' || type === 'On_site') return 'On Site';
    return type;
};

const InterviewDrawer: React.FC<InterviewDrawerProps> = ({
    isOpen,
    onClose,
    candidateId,
    candidateName,
    onSave
}) => {
    const { t } = useLanguage();
    const { showSuccess, showError } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [interviews, setInterviews] = useState<Interview[]>([]);
    
    const urlTab = searchParams.get('drawerTab') as 'schedule' | 'history' | null;
    const activeTab = urlTab === 'history' ? 'history' : 'schedule';
    
    const setActiveTab = (tab: 'schedule' | 'history') => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('drawerTab', tab);
            return newParams;
        }, { replace: true });
    };

    const [loading, setLoading] = useState(false);
    const [isAddingNew, setIsAddingNew] = useState(false);
    const [editingInterview, setEditingInterview] = useState<Interview | null>(null);
    const [saving, setSaving] = useState(false);
    const [teamMembers, setTeamMembers] = useState<Member[]>([]);
    const [newInterview, setNewInterview] = useState<Partial<Interview>>({
        type: 'Phone',
        status: 'Scheduled',
        interviewDate: new Date().toISOString().split('T')[0],
        interviewTime: '10:00',
        interviewerIds: [],
        interviewerNames: []
    });

    useEffect(() => {
        if (isOpen && candidateId) {
            loadInterviews();
            loadTeamMembers();
        }
        if (!isOpen) {
            resetForm();
        }
    }, [isOpen, candidateId]);

    // Recalculate interviewerIds when teamMembers loads while in edit mode
    useEffect(() => {
        if (teamMembers.length > 0 && editingInterview && newInterview.interviewerNames?.length) {
            const matchedIds = teamMembers
                .filter(m => newInterview.interviewerNames!.some(name =>
                    name.toLowerCase() === m.name.toLowerCase() ||
                    m.name.toLowerCase().includes(name.toLowerCase())
                ))
                .map(m => m.id as number);

            // Only update if we actually found matches or don't have IDs yet
            if (matchedIds.length > 0) {
                setNewInterview(prev => ({
                    ...prev,
                    interviewerIds: matchedIds
                }));
            }
        }
    }, [teamMembers.length]);

    const loadInterviews = async () => {
        setLoading(true);
        try {
            const response = await fetch(`/api/recruitment/candidates/${candidateId}/interviews`);
            if (response.ok) {
                const data = await response.json();
                setInterviews(data);
            }
        } catch (error) {
            console.error('Error loading interviews:', error);
        } finally {
            setLoading(false);
        }
    };

    const loadTeamMembers = async () => {
        try {
            const response = await fetch('/api/members');
            if (response.ok) {
                const data = await response.json();
                setTeamMembers(data);
            }
        } catch (error) {
            console.error('Error loading team members:', error);
        }
    };

    const resetForm = () => {
        setIsAddingNew(false);
        setEditingInterview(null);
        setNewInterview({
            type: 'Phone',
            status: 'Scheduled',
            interviewDate: new Date().toISOString().split('T')[0],
            interviewTime: '10:00',
            interviewerIds: [],
            interviewerNames: []
        });
    };

    const handleAddInterview = async () => {
        setSaving(true);
        try {
            if (editingInterview?.id) {
                // Update existing interview
                const response = await fetch(`/api/recruitment/interviews/${editingInterview.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        ...newInterview,
                        candidateId,
                        candidateName
                    })
                });

                if (response.ok) {
                    reportUsage('RECRUITMENT', 'edit');
                    showSuccess('Interview updated successfully');
                    resetForm();
                    loadInterviews();
                    onSave?.();
                } else {
                    showError('Failed to update interview');
                }
            } else {
                // Create new interview
                const response = await fetch(`/api/recruitment/candidates/${candidateId}/interviews`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        ...newInterview,
                        candidateId,
                        candidateName
                    })
                });

                if (response.ok) {
                    reportUsage('RECRUITMENT', 'create');
                    showSuccess('Interview scheduled successfully');
                    resetForm();
                    loadInterviews();
                    onSave?.();
                } else {
                    showError('Failed to schedule interview');
                }
            }
        } catch (error) {
            showError(editingInterview?.id ? 'Failed to update interview' : 'Failed to schedule interview');
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateInterview = async (interviewId: number, updates: Partial<Interview>) => {
        try {
            const response = await fetch(`/api/recruitment/interviews/${interviewId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updates)
            });

            if (response.ok) {
                reportUsage('RECRUITMENT', 'edit');
                showSuccess('Interview updated successfully');
                loadInterviews();
                onSave?.();
            }
        } catch (error) {
            showError('Failed to update interview');
        }
    };

    const handleDeleteInterview = async (interviewId: number) => {
        try {
            const response = await fetch(`/api/recruitment/interviews/${interviewId}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                showSuccess('Interview deleted successfully');
                loadInterviews();
                onSave?.();
            }
        } catch (error) {
            showError('Failed to delete interview');
        }
    };

    const handleEditInterview = (interview: Interview) => {
        setEditingInterview(interview);
        setIsAddingNew(false);

        // Use provided interviewerIds/interviewerNames or derive from interviewer string
        let interviewerIds = interview.interviewerIds || [];
        let interviewerNames = interview.interviewerNames || [];

        // Always try to derive from interviewer string if we don't have valid IDs
        if (interview.interviewer) {
            const interviewerNamesList = interview.interviewer.split(',').map(n => n.trim()).filter(Boolean);
            if (interviewerNamesList.length > 0) {
                interviewerNames = interviewerNamesList;
            }
        }

        // Only use provided IDs if they have values, otherwise derive from names
        if (interviewerIds.length === 0 && interviewerNames.length > 0) {
            if (teamMembers.length > 0) {
                interviewerIds = teamMembers
                    .filter(m => interviewerNames.some(name =>
                        name.toLowerCase() === m.name.toLowerCase() ||
                        m.name.toLowerCase().includes(name.toLowerCase())
                    ))
                    .map(m => m.id as number);
            }
        }

        setNewInterview({
            type: interview.type,
            status: interview.status,
            interviewDate: interview.interviewDate,
            interviewTime: interview.interviewTime,
            interviewer: interview.interviewer || interviewerNames.join(', ') || '',
            interviewerIds,
            interviewerNames,
            comments: interview.comments
        });
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title="Interview Management"
            subtitle={`Candidate: ${candidateName}`}
            widthClass="w-full md:w-[900px]"
            headerTabItems={[
                {
                    id: 'schedule',
                    label: t('recruitment.interviewDrawer.tab.schedule'),
                    icon: <Calendar size={16} />,
                    isActive: activeTab === 'schedule',
                    onClick: () => setActiveTab('schedule')
                },
                {
                    id: 'history',
                    label: t('recruitment.interviewDrawer.tab.history'),
                    icon: <History size={16} />,
                    isActive: activeTab === 'history',
                    onClick: () => setActiveTab('history')
                }
            ]}
        >
                    {activeTab === 'schedule' ? (
                        <>
                            {/* Add New Interview Button */}
                            {!isAddingNew && !editingInterview && (
                                <button
                                    onClick={() => setIsAddingNew(true)}
                                    className="w-full mb-4 flex items-center justify-center gap-2 px-4 py-3 bg-blue-50 text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
                                >
                                    <Plus size={18} />
                                    {t('recruitment.interview.schedule')}
                                </button>
                            )}

                            {/* New/Edit Interview Form */}
                            {(isAddingNew || editingInterview) && (
                                <div className="mb-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
                                    <h3 className="text-sm font-semibold text-gray-900 mb-4">
                                        {editingInterview ? t('recruitment.interview.edit') : t('recruitment.interview.addNew')}
                                    </h3>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.interview.type')}</label>
                                            <select
                                                value={newInterview.type}
                                                onChange={(e) => setNewInterview({ ...newInterview, type: e.target.value as any })}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                            >
                                                <option value="Phone">Phone</option>
                                                <option value="Video">Video</option>
                                                <option value="On-site">On-site</option>
                                            </select>
                                        </div>
                                        <div>
                                            <DatePicker
                                                label="Date"
                                                value={newInterview.interviewDate || ''}
                                                onChange={(value) => setNewInterview({ ...newInterview, interviewDate: value })}
                                                placeholder="Select date"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Time</label>
                                            <input
                                                type="time"
                                                value={newInterview.interviewTime}
                                                onChange={(e) => setNewInterview({ ...newInterview, interviewTime: e.target.value })}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                            />
                                        </div>
                                        <div>
                                            <MemberMultiSelect
                                                label={t('recruitment.interview.interviewers')}
                                                members={teamMembers}
                                                selectedIds={newInterview.interviewerIds || []}
                                                onChange={(ids) => {
                                                    const selectedMembers = teamMembers.filter(m => ids.some(id => id == m.id));
                                                    setNewInterview({
                                                        ...newInterview,
                                                        interviewerIds: ids as number[],
                                                        interviewerNames: selectedMembers.map(m => m.name),
                                                        interviewer: selectedMembers.map(m => m.name).join(', ')
                                                    });
                                                }}
                                                placeholder={t('recruitment.interview.selectInterviewers')}
                                                triggerClassName="h-10 px-3"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex gap-2 mt-4">
                                        <button
                                            onClick={handleAddInterview}
                                            disabled={saving}
                                            className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                        >
                                            {saving && <Loader2 size={16} className="animate-spin" />}
                                            {saving ? (editingInterview ? t('recruitment.interview.update') : t('recruitment.interview.scheduling')) : (editingInterview ? t('recruitment.interview.update') : t('recruitment.interview.schedule'))}
                                        </button>
                                        <button
                                            onClick={resetForm}
                                            disabled={saving}
                                            className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {t('recruitment.common.cancel')}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Interviews List */}
                            {loading ? (
                                <div className="text-center py-8 text-gray-500">Loading interviews...</div>
                            ) : interviews.length === 0 ? (
                                <div className="text-center py-8 text-gray-500">
                                    No interviews scheduled yet
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {interviews.map((interview) => (
                                        <div key={interview.id} className="p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md transition-shadow">
                                            <div className="flex items-start justify-between">
                                                <div className="flex-1">
                                                    <div className="flex items-center gap-3 mb-2">
                                                        <span className={`px-2 py-1 text-xs font-medium rounded ${interview.type === 'Phone' ? 'bg-blue-100 text-blue-700' :
                                                            interview.type === 'Video' ? 'bg-purple-100 text-purple-700' :
                                                                'bg-green-100 text-green-700'
                                                            }`}>
                                                            {formatInterviewType(interview.type)}
                                                        </span>
                                                        <span className={`px-2 py-1 text-xs font-medium rounded ${interview.status === 'Scheduled' ? 'bg-yellow-100 text-yellow-700' :
                                                            interview.status === 'Completed' ? 'bg-green-100 text-green-700' :
                                                                'bg-gray-100 text-gray-700'
                                                            }`}>
                                                            {interview.status}
                                                        </span>
                                                    </div>
                                                    <div className="space-y-1 text-sm text-gray-600">
                                                        <div className="flex items-center gap-2">
                                                            <Calendar size={14} />
                                                            <span>{interview.interviewDate}</span>
                                                            <Clock size={14} className="ml-2" />
                                                            <span>{interview.interviewTime}</span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <User size={14} />
                                                            <span>{interview.interviewer || 'Not assigned'}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        onClick={() => handleEditInterview(interview)}
                                                        className="p-2 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                                        title="Edit interview"
                                                    >
                                                        <Pencil size={16} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteInterview(interview.id!)}
                                                        className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                                                        title="Delete interview"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </>
                    ) : (
                        <InterviewHistoryTab candidateId={candidateId} />
                    )}
        </StandardDrawer>
    );
};

export default InterviewDrawer;
