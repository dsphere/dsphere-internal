import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';

type ApprovalChainStepState = 'done' | 'current' | 'upcoming' | 'rejected';

export interface ApprovalChainStep {
    key: string;
    label: string;
    assigneeName?: string | null;
    assigneeAvatarUrl?: string | null;
    state: ApprovalChainStepState;
}

interface ApprovalChainCardProps {
    title: string;
    steps: ApprovalChainStep[];
    emptyText: string;
    rejectionReason?: string | null;
    rejectionTitle?: string;
    rejectionReasonLabel?: string;
}

const ApprovalChainCard: React.FC<ApprovalChainCardProps> = ({
    title,
    steps,
    emptyText,
    rejectionReason,
    rejectionTitle,
    rejectionReasonLabel
}) => {
    const hasSteps = Array.isArray(steps) && steps.length > 0;
    const hasRejection = Boolean(rejectionReason && String(rejectionReason).trim());
    const [failedAvatarKeys, setFailedAvatarKeys] = useState<Record<string, boolean>>({});

    return (
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm relative overflow-hidden">
            {hasRejection && (
                <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-lg flex gap-3 text-red-700 animate-fade-in">
                    <AlertCircle size={20} className="shrink-0 mt-0.5" />
                    <div>
                        <h5 className="font-semibold text-sm">{rejectionTitle || 'Rejected'}</h5>
                        <p className="text-sm mt-1">
                            {rejectionReasonLabel || 'Reason'}: {String(rejectionReason || '')}
                        </p>
                    </div>
                </div>
            )}

            <div className="absolute top-0 left-0 w-1 h-full bg-blue-600"></div>
            <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wider mb-4">{title}</h4>
            {!hasSteps ? (
                <div className="text-sm text-gray-500">{emptyText}</div>
            ) : (
                <div className="flex items-center justify-between relative z-10">
                    {steps.map((step, index) => {
                        const isDone = step.state === 'done';
                        const isCurrent = step.state === 'current';
                        const isRejected = step.state === 'rejected';
                        const isActive = isDone || isCurrent || isRejected;
                        const stepRenderKey = step.key || String(index);
                        const avatarSrc = getPrivateAvatarProxyUrl(step.assigneeAvatarUrl || '');
                        const showAvatar = Boolean(avatarSrc) && !failedAvatarKeys[stepRenderKey];

                        return (
                            <div key={stepRenderKey} className="flex flex-col items-center flex-1 relative group">
                                {index > 0 && (
                                    <div
                                        className={`absolute top-4 -left-1/2 w-full h-1 -z-10 ${
                                            isActive ? 'bg-blue-600' : 'bg-gray-200'
                                        }`}
                                    />
                                )}
                                <div
                                    className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all duration-300
                                                ${
                                                    isRejected
                                                        ? 'bg-red-600 border-red-600 text-white'
                                                        : isDone
                                                          ? 'bg-blue-600 border-blue-600 text-white'
                                                          : isCurrent
                                                            ? 'bg-white border-blue-600 text-blue-600 shadow-[0_0_0_4px_rgba(37,99,235,0.2)]'
                                                            : 'bg-white border-gray-300 text-gray-300'
                                                }
                                            `}
                                >
                                    {isRejected ? (
                                        <X size={14} />
                                    ) : isDone ? (
                                        <CheckCircle2 size={16} />
                                    ) : (
                                        <span className="text-xs font-bold">{index + 1}</span>
                                    )}
                                </div>
                                <span className={`mt-2 text-xs font-medium ${isActive ? 'text-gray-800' : 'text-gray-400'}`}>
                                    {step.label}
                                </span>
                                <div className={`mt-1 flex items-center gap-1.5 ${isActive ? 'text-gray-600' : 'text-gray-400'}`}>
                                    {showAvatar ? (
                                        <img
                                            src={avatarSrc}
                                            alt={step.assigneeName || 'Approver'}
                                            className="w-4 h-4 rounded-full object-cover border border-gray-200"
                                            onError={() =>
                                                setFailedAvatarKeys((prev) => ({
                                                    ...prev,
                                                    [stepRenderKey]: true
                                                }))
                                            }
                                        />
                                    ) : (
                                        <div className="w-4 h-4 rounded-full bg-gray-200 text-[9px] text-gray-600 flex items-center justify-center border border-gray-300">
                                            {String(step.assigneeName || '-')
                                                .slice(0, 1)
                                                .toUpperCase()}
                                        </div>
                                    )}
                                    <span className="text-[11px] text-center">{step.assigneeName || '-'}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default ApprovalChainCard;
