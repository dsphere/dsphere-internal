import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Star, MessageSquare, Loader2 } from 'lucide-react';
import { useDialog } from '../../hooks/useDialog';
import { useLanguage } from '../../contexts/useLanguage';

interface InterviewResultModalProps {
    isOpen: boolean;
    onClose: () => void;
    interview: {
        id: number;
        candidateId: number;
        candidateName: string;
        interviewDate: string;
        interviewTime: string;
        type: string;
        status?: string;
        rating?: number;
        feedback?: string;
    };
    onSave: () => void;
}

// Helper function to format interview type for display
const formatInterviewType = (type: string): string => {
    if (type === 'On-site' || type === 'On_site') return 'On Site';
    return type;
};

const InterviewResultModal: React.FC<InterviewResultModalProps> = ({
    isOpen,
    onClose,
    interview,
    onSave
}) => {
    const { showSuccess, showError } = useDialog();
    const { t } = useLanguage();
    const [formData, setFormData] = useState({
        status: interview.status || 'Scheduled',
        rating: interview.rating || 0,
        feedback: interview.feedback || ''
    });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setFormData({
                status: interview.status || 'Scheduled',
                rating: interview.rating || 0,
                feedback: interview.feedback || ''
            });
        }
    }, [isOpen, interview]);

    const handleSave = async () => {
        setSaving(true);
        try {
            const response = await fetch(`/api/recruitment/interview-feedback`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    interviewId: interview.id,
                    candidateId: interview.candidateId,
                    result: formData.status,
                    rating: formData.rating > 0 ? formData.rating : null,
                    feedback: formData.feedback
                })
            });

            if (!response.ok) {
                throw new Error('Failed to submit interview feedback');
            }

            showSuccess('Interview feedback submitted successfully');
            onSave();
            onClose();
        } catch (error) {
            console.error('Error submitting interview feedback:', error);
            showError('Failed to submit interview feedback');
        } finally {
            setSaving(false);
        }
    };

    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4 max-h-[90vh] overflow-hidden flex flex-col">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-blue-500 to-blue-600">
                    <div>
                        <h2 className="text-xl font-bold text-white">Interview Result</h2>
                        <p className="text-sm text-blue-100 mt-0.5">{interview.candidateName}</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-white/20 rounded-lg transition-colors"
                    >
                        <X size={20} className="text-white" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                    {/* Interview Info */}
                    <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-600">Date:</span>
                            <span className="font-medium text-gray-900">{interview.interviewDate}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-600">Time:</span>
                            <span className="font-medium text-gray-900">{interview.interviewTime}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-600">Type:</span>
                            <span className="font-medium text-gray-900">{formatInterviewType(interview.type)}</span>
                        </div>
                    </div>

                    {/* Status */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('recruitment.interview.result')} <span className="text-red-500">*</span>
                        </label>
                        <div className="grid grid-cols-3 gap-3">
                            {[
                                { value: 'Pass', label: 'Pass', color: 'green' },
                                { value: 'Reject', label: 'Reject', color: 'red' },
                                { value: 'On-hold', label: 'On-hold', color: 'yellow' }
                            ].map((statusOption) => (
                                <button
                                    key={statusOption.value}
                                    type="button"
                                    onClick={() => setFormData({ ...formData, status: statusOption.value })}
                                    className={`px-4 py-2.5 rounded-lg font-medium text-sm transition-all ${formData.status === statusOption.value
                                        ? `bg-${statusOption.color}-500 text-white shadow-lg shadow-${statusOption.color}-200`
                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                        }`}
                                >
                                    {statusOption.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Rating */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('recruitment.interview.rating')} (1-5)
                        </label>
                        <div className="flex items-center gap-2">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                    key={star}
                                    type="button"
                                    onClick={() => setFormData({ ...formData, rating: star })}
                                    className="transition-transform hover:scale-110"
                                >
                                    <Star
                                        size={32}
                                        className={`${star <= formData.rating
                                            ? 'fill-yellow-400 text-yellow-400'
                                            : 'text-gray-300'
                                            }`}
                                    />
                                </button>
                            ))}
                            {formData.rating > 0 && (
                                <span className="ml-2 text-sm font-medium text-gray-700">
                                    {formData.rating}/5
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Feedback/Comments */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            <MessageSquare size={16} className="inline mr-1" />
                            {t('recruitment.interview.feedback')} & Comments (Optional)
                        </label>
                        <textarea
                            value={formData.feedback}
                            onChange={(e) => setFormData({ ...formData, feedback: e.target.value })}
                            placeholder="Share your thoughts about the candidate's performance, strengths, areas for improvement..."
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                            rows={5}
                        />
                    </div>
                </div>

                {/* Footer */}
                <div className="flex gap-3 px-6 py-4 border-t border-gray-200 bg-gray-50">
                    <button
                        onClick={onClose}
                        className="flex-1 px-4 py-2.5 bg-white text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors font-medium"
                        disabled={saving}
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {saving ? 'Saving...' : 'Save Result'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default InterviewResultModal;
