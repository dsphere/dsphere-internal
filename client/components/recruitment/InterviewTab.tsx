import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, User, MessageSquare, Plus, Minus, CheckCircle, XCircle, Clock } from 'lucide-react';
import { Candidate } from '../../types';
import { useDialog } from '../../hooks/useDialog';
import DatePicker from '../uicontrols/DatePicker';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useLanguage } from '../../contexts/useLanguage';

interface InterviewTabProps {
    formData: Partial<Candidate>;
    setFormData: (data: Partial<Candidate>) => void;
    isEditMode?: boolean;
}

interface InterviewRecord {
    id?: string;
    date: string;
    interviewer: string;
    comments: string;
    status: 'Pass' | 'On Hold' | 'Rejected';
}

const InterviewTab: React.FC<InterviewTabProps> = ({ formData, setFormData, isEditMode = false }) => {
    const { dialogConfig, showWarning, closeDialog } = useDialog();
    const { t } = useLanguage();
    const [searchParams, setSearchParams] = useSearchParams();
    
    const showAddForm = searchParams.get('addInterview') === 'true';
    const setShowAddForm = (show: boolean) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            if (show) {
                newParams.set('addInterview', 'true');
            } else {
                newParams.delete('addInterview');
            }
            return newParams;
        }, { replace: true });
    };

    const [newInterview, setNewInterview] = useState<InterviewRecord>({
        date: '',
        interviewer: '',
        comments: '',
        status: 'On Hold',
    });

    // Get interviews from formData (stored as JSON)
    const interviews: InterviewRecord[] = (formData as any).interviews || [];

    const handleAddInterview = () => {
        if (!newInterview.date || !newInterview.interviewer) {
            showWarning('Please fill in date and interviewer', 'Missing Information');
            return;
        }

        const updatedInterviews = [
            ...interviews,
            { ...newInterview, id: Date.now().toString() }
        ];

        setFormData({ ...formData, interviews: updatedInterviews } as any);

        // Reset form
        setNewInterview({
            date: '',
            interviewer: '',
            comments: '',
            status: 'On Hold',
        });
        setShowAddForm(false);
    };

    const handleDeleteInterview = (id: string) => {
        const updatedInterviews = interviews.filter(interview => interview.id !== id);
        setFormData({ ...formData, interviews: updatedInterviews } as any);
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'Pass': return 'bg-green-100 text-green-700 border-green-200';
            case 'On Hold': return 'bg-yellow-100 text-yellow-700 border-yellow-200';
            case 'Rejected': return 'bg-red-100 text-red-700 border-red-200';
            default: return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'Pass': return <CheckCircle size={16} className="text-green-600" />;
            case 'On Hold': return <Clock size={16} className="text-yellow-600" />;
            case 'Rejected': return <XCircle size={16} className="text-red-600" />;
            default: return <Clock size={16} className="text-gray-400" />;
        }
    };

    if (!isEditMode && interviews.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <Calendar size={48} className="mb-3 opacity-50" />
                <p className="text-sm">{t('recruitment.interviewTab.noInterviewRecords')}</p>
            </div>
        );
    }

    return (
        <>
            <div className="space-y-6">
                {/* Add Interview Button - Edit Mode Only */}
                {isEditMode && (
                    <div className="flex justify-end">
                        <button
                            type="button"
                            onClick={() => setShowAddForm(!showAddForm)}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-semibold shadow-sm"
                        >
                            {showAddForm ? <Minus size={16} /> : <Plus size={16} />}
                            {showAddForm ? t('recruitment.interviewTab.cancel') : t('recruitment.interviewTab.addInterview')}
                        </button>
                    </div>
                )}

                {/* Add Interview Form */}
                {isEditMode && showAddForm && (
                    <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border-2 border-blue-200 rounded-xl p-5 shadow-sm">
                        <h3 className="text-lg font-bold text-gray-800 mb-4">{t('recruitment.interviewTab.addInterviewRecord')}</h3>

                        <div className="space-y-4">
                            {/* Date */}
                            <div>
                                <DatePicker
                                    label={t('recruitment.interviewTab.interviewDate') + ' *'}
                                    value={newInterview.date}
                                    onChange={value => setNewInterview({ ...newInterview, date: value })}
                                    placeholder="Select date"
                                />
                            </div>

                            {/* Interviewer */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-2">
                                    <User size={14} className="text-indigo-600" />
                                    {t('recruitment.interviewTab.interviewer')} *
                                </label>
                                <input
                                    type="text"
                                    value={newInterview.interviewer}
                                    onChange={e => setNewInterview({ ...newInterview, interviewer: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                    placeholder={t('recruitment.interviewTab.placeholder.interviewer')}
                                />
                            </div>

                            {/* Status */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('recruitment.interviewTab.interviewStatus')}</label>
                                <select
                                    value={newInterview.status}
                                    onChange={e => setNewInterview({ ...newInterview, status: e.target.value as any })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                >
                                    <option value="On Hold">{t('recruitment.interviewTab.status.onHold')}</option>
                                    <option value="Pass">{t('recruitment.interviewTab.status.pass')}</option>
                                    <option value="Rejected">{t('recruitment.interviewTab.status.rejected')}</option>
                                </select>
                            </div>

                            {/* Comments */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-2">
                                    <MessageSquare size={14} className="text-gray-600" />
                                    {t('recruitment.interviewTab.comments')}
                                </label>
                                <textarea
                                    rows={4}
                                    value={newInterview.comments}
                                    onChange={e => setNewInterview({ ...newInterview, comments: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                    placeholder={t('recruitment.interviewTab.placeholder.comments')}
                                />
                            </div>

                            {/* Submit Button */}
                            <div className="flex justify-end">
                                <button
                                    type="button"
                                    onClick={handleAddInterview}
                                    className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-semibold shadow-sm"
                                >
                                    {t('recruitment.interviewTab.addInterview')}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Interview Records Timeline */}
                {interviews.length > 0 && (
                    <div className="relative">
                        {/* Vertical line */}
                        <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-blue-200 via-indigo-200 to-transparent"></div>

                        {interviews.map((interview, index) => (
                            <div key={interview.id || index} className="relative pl-16 pb-8 last:pb-0">
                                {/* Timeline dot */}
                                <div className="absolute left-3.5 top-2 w-5 h-5 rounded-full bg-white border-2 border-blue-500 shadow-sm flex items-center justify-center">
                                    <Calendar size={12} className="text-blue-500" />
                                </div>

                                {/* Interview card */}
                                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                                    {/* Header */}
                                    <div className="flex items-start justify-between mb-3">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2 text-gray-600 mb-2">
                                                <Calendar size={16} className="text-blue-500" />
                                                <span className="text-lg font-bold text-gray-900">
                                                    {new Date(interview.date).toLocaleDateString('en-US', {
                                                        year: 'numeric',
                                                        month: 'long',
                                                        day: 'numeric'
                                                    })}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 text-gray-600">
                                                <User size={14} className="text-indigo-500" />
                                                <span className="text-sm font-medium">{interview.interviewer}</span>
                                            </div>
                                        </div>

                                        {/* Delete button - Edit mode only */}
                                        {isEditMode && interview.id && (
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteInterview(interview.id!)}
                                                className="text-gray-400 hover:text-red-500 transition-colors p-1"
                                            >
                                                <XCircle size={18} />
                                            </button>
                                        )}
                                    </div>

                                    {/* Status Badge */}
                                    <div className="mb-3">
                                        <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold border ${getStatusColor(interview.status)}`}>
                                            {getStatusIcon(interview.status)}
                                            {interview.status}
                                        </span>
                                    </div>

                                    {/* Comments */}
                                    {interview.comments && (
                                        <div className="mt-3 p-4 bg-gray-50 rounded-lg border border-gray-200">
                                            <div className="flex items-start gap-2">
                                                <MessageSquare size={16} className="text-gray-500 mt-0.5 flex-shrink-0" />
                                                <div className="flex-1">
                                                    <div className="text-xs font-semibold text-gray-600 mb-1">{t('recruitment.interviewTab.comments')}</div>
                                                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                                                        {interview.comments}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default InterviewTab;
