import React, { useState, useEffect } from 'react';
import { Calendar, User, Star, FileText } from 'lucide-react';

interface InterviewHistoryTabProps {
    candidateId: number;
}

interface FeedbackItem {
    id: number;
    interview_id: number;
    interviewer_id: number;
    candidate_id: number;
    result: 'Pass' | 'Reject' | 'On-hold';
    rating: number | null;
    feedback: string | null;
    strengths: string | null;
    weaknesses: string | null;
    created_at: string;
    interviewers?: {
        id: number;
        name: string;
    };
    interviews?: {
        id: number;
        scheduled_at: string;
        type: string;
    };
}

// Helper function to format interview type for display
const formatInterviewType = (type: string): string => {
    if (type === 'On-site' || type === 'On_site') return 'On Site';
    return type;
};

const InterviewHistoryTab: React.FC<InterviewHistoryTabProps> = ({ candidateId }) => {
    const [history, setHistory] = useState<FeedbackItem[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        loadHistory();
    }, [candidateId]);

    const loadHistory = async () => {
        setLoading(true);
        try {
            const response = await fetch(`/api/recruitment/candidates/${candidateId}/feedback`);
            if (response.ok) {
                const data = await response.json();
                setHistory(data);
            }
        } catch (error) {
            console.error('Error loading interview history:', error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return <div className="text-center py-12 text-gray-500">Loading interview history...</div>;
    }

    if (history.length === 0) {
        return (
            <div className="text-center py-12 text-gray-500">
                <FileText size={48} className="mx-auto mb-3 opacity-50" />
                <p>No interview feedback recorded yet</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Interview Feedback History</h3>

            <div className="relative">
                {/* Timeline line */}
                <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gray-200"></div>

                {/* Timeline items */}
                <div className="space-y-6">
                    {history.map((feedback) => (
                        <div key={feedback.id} className="relative pl-16">
                            {/* Timeline dot */}
                            <div
                                className={`absolute left-4 w-4 h-4 rounded-full border-2 border-white ${feedback.result === 'Pass' ? 'bg-green-500' :
                                    feedback.result === 'Reject' ? 'bg-red-500' :
                                        'bg-yellow-500'
                                    }`}
                                style={{ top: '1.5rem' }}
                            ></div>

                            {/* Feedback card */}
                            <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
                                {/* Header */}
                                <div className="flex items-start justify-between mb-3">
                                    <div>
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className={`px-2 py-1 text-xs font-medium rounded ${feedback.result === 'Pass' ? 'bg-green-100 text-green-700' :
                                                feedback.result === 'Reject' ? 'bg-red-100 text-red-700' :
                                                    'bg-yellow-100 text-yellow-700'
                                                }`}>
                                                {feedback.result}
                                            </span>
                                            {feedback.rating && (
                                                <div className="flex items-center gap-1">
                                                    {[...Array(5)].map((_, i) => (
                                                        <Star
                                                            key={i}
                                                            size={14}
                                                            className={i < feedback.rating! ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        <p className="text-sm text-gray-600">
                                            <User size={14} className="inline mr-1" />
                                            {feedback.interviewers?.name || 'Unknown Interviewer'}
                                        </p>
                                    </div>
                                    <div className="text-right text-xs text-gray-500">
                                        <div>{new Date(feedback.created_at).toLocaleDateString()}</div>
                                        <div>{new Date(feedback.created_at).toLocaleTimeString()}</div>
                                    </div>
                                </div>

                                {/* Interview details */}
                                {feedback.interviews && (
                                    <div className="mb-3 text-sm text-gray-600 bg-gray-50 p-2 rounded">
                                        <Calendar size={14} className="inline mr-1" />
                                        {new Date(feedback.interviews.scheduled_at).toLocaleDateString()} - {formatInterviewType(feedback.interviews.type)}
                                    </div>
                                )}

                                {/* Feedback content */}
                                {feedback.feedback && (
                                    <div className="mb-3">
                                        <p className="text-sm font-medium text-gray-700 mb-1">Feedback:</p>
                                        <p className="text-sm text-gray-600">{feedback.feedback}</p>
                                    </div>
                                )}

                                {/* Strengths */}
                                {feedback.strengths && (
                                    <div className="mb-3">
                                        <p className="text-sm font-medium text-green-700 mb-1">✓ Strengths:</p>
                                        <p className="text-sm text-gray-600">{feedback.strengths}</p>
                                    </div>
                                )}

                                {/* Weaknesses */}
                                {feedback.weaknesses && (
                                    <div>
                                        <p className="text-sm font-medium text-orange-700 mb-1">⚠ Areas for Improvement:</p>
                                        <p className="text-sm text-gray-600">{feedback.weaknesses}</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default InterviewHistoryTab;
