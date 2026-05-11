import React from 'react';
import { FileText, Mail, Phone, User, Briefcase, Star, TrendingUp, Award, MessageSquare, Upload, Loader2, CheckCircle, Sparkles } from 'lucide-react';
import { Candidate, JobPosting } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface BasicInfoTabProps {
    formData: Partial<Candidate>;
    setFormData: (data: Partial<Candidate>) => void;
    jobs: JobPosting[];
    fileInputRef: React.RefObject<HTMLInputElement>;
    parsing: boolean;
    handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onViewResume?: () => void;
    isEditMode?: boolean;
}

const BasicInfoTab: React.FC<BasicInfoTabProps> = ({
    formData,
    setFormData,
    jobs,
    fileInputRef,
    parsing,
    handleFileChange,
    onViewResume,
    isEditMode = false,
}) => {
    const { t } = useLanguage();

    // Find the job title for the candidate
    const jobTitle = formData.jobId
        ? jobs.find(job => job.id === formData.jobId)?.title
        : t('recruitment.basicInfo.generalApplication');

    // Get status color
    const getStatusColor = (status: string | undefined) => {
        switch (status) {
            case 'New': return 'bg-blue-100 text-blue-700 border-blue-200';
            case 'Screening': return 'bg-purple-100 text-purple-700 border-purple-200';
            case 'Interview': return 'bg-orange-100 text-orange-700 border-orange-200';
            case 'Offer': return 'bg-yellow-100 text-yellow-700 border-yellow-200';
            case 'Hired': return 'bg-green-100 text-green-700 border-green-200';
            case 'Rejected': return 'bg-red-100 text-red-700 border-red-200';
            default: return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };

    // Get stability color
    const getStabilityColor = (stability: string | undefined) => {
        switch (stability) {
            case 'High': return 'bg-green-100 text-green-700 border-green-200';
            case 'Medium': return 'bg-yellow-100 text-yellow-700 border-yellow-200';
            case 'Low': return 'bg-red-100 text-red-700 border-red-200';
            default: return 'bg-gray-100 text-gray-500 border-gray-200';
        }
    };

    return (
        <div className="space-y-6">
            {/* Resume Upload Section - Only in Edit Mode */}
            {isEditMode && (
                <div className="relative bg-gradient-to-br from-indigo-50 via-purple-50 to-blue-50 rounded-xl p-5 border-2 border-indigo-200/50 shadow-sm overflow-hidden">
                    {/* AI Badge */}
                    <div className="absolute top-3 right-3">
                        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-full text-xs font-semibold shadow-md">
                            <Sparkles size={12} className="animate-pulse" />
                            {t('recruitment.basicInfo.aiPowered')}
                        </div>
                    </div>

                    <label className="block text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                        <Sparkles size={16} className="text-indigo-600" />
                        {t('recruitment.basicInfo.resumeUpload')}
                    </label>

                    <div className="flex items-center gap-4">
                        <input
                            type="file"
                            ref={fileInputRef}
                            className="hidden"
                            accept=".pdf"
                            onChange={handleFileChange}
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={parsing}
                            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-lg shadow-md hover:shadow-lg transition-all text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {parsing ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                            {parsing ? t('recruitment.basicInfo.parsing') : t('recruitment.basicInfo.uploadResume')}
                        </button>

                        {formData.resumeUrl && (
                            <div className="flex items-center gap-2">
                                <div className="flex items-center gap-2 text-green-700 text-sm bg-green-100 px-3 py-1.5 rounded-lg border border-green-200 shadow-sm">
                                    <CheckCircle size={14} />
                                    <span className="font-medium">{t('recruitment.basicInfo.uploaded')}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onViewResume?.();
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-medium shadow-sm"
                                >
                                    <FileText size={14} />
                                    {t('recruitment.basicInfo.view')}
                                </button>
                            </div>
                        )}
                    </div>

                    {/* AI Features Description */}
                    <div className="mt-3 p-3 bg-white/60 backdrop-blur-sm rounded-lg border border-indigo-100">
                        <div className="flex items-start gap-2">
                            <Sparkles size={14} className="text-indigo-600 mt-0.5 flex-shrink-0" />
                            <div className="text-xs text-gray-700 space-y-1">
                                <p className="font-semibold text-indigo-900">{t('recruitment.basicInfo.aiPoweredResumeParsing')}</p>
                                <p className="text-gray-600">
                                    {t('recruitment.basicInfo.aiDescription')}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Header Card - Name & Position */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                    <User size={14} /> {t('recruitment.basicInfo.candidateInfo', 'Candidate Info')}
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Name */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">
                            {t('recruitment.basicInfo.candidateName', 'Candidate Name')}
                        </label>
                        {isEditMode ? (
                            <input
                                type="text"
                                value={formData.name || ''}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                placeholder={t('recruitment.basicInfo.candidateName')}
                            />
                        ) : (
                            <p className="text-gray-900 font-medium">{formData.name || '-'}</p>
                        )}
                    </div>

                    {/* Job Position */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">
                            {t('recruitment.candidate.jobPosition', 'Position')}
                        </label>
                        {isEditMode ? (
                            <select
                                value={formData.jobId || ''}
                                onChange={(e) => setFormData({ ...formData, jobId: e.target.value })}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                                aria-label={t('recruitment.candidate.jobPosition')}
                            >
                                <option value="">{t('recruitment.basicInfo.generalApplication')}</option>
                                {jobs.map(job => (
                                    <option key={job.id} value={job.id}>{job.title}</option>
                                ))}
                            </select>
                        ) : (
                            <p className="text-gray-900 font-medium">{jobTitle || '-'}</p>
                        )}
                    </div>

                    {/* Status */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">
                            {t('recruitment.candidates.table.status', 'Status')}
                        </label>
                        {isEditMode ? (
                            <select
                                value={formData.status || 'New'}
                                onChange={(e) => setFormData({ ...formData, status: e.target.value as Candidate['status'] })}
                                className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white ${getStatusColor(formData.status)}`}
                                aria-label={t('recruitment.candidates.table.status')}
                            >
                                <option value="New">{t('recruitment.candidate.status.new')}</option>
                                <option value="Screening">{t('recruitment.candidate.status.screening')}</option>
                                <option value="Interview">{t('recruitment.candidate.status.interview')}</option>
                                <option value="Offer">{t('recruitment.candidate.status.offer')}</option>
                                <option value="Hired">{t('recruitment.candidate.status.hired')}</option>
                                <option value="Rejected">{t('recruitment.candidate.status.rejected')}</option>
                            </select>
                        ) : (
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(formData.status)}`}>
                                {formData.status || 'New'}
                            </span>
                        )}
                    </div>

                    {/* Rating */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">
                            {t('recruitment.basicInfo.rating', 'Rating')}
                        </label>
                        {formData.rating !== undefined && formData.rating > 0 ? (
                            <div className="flex items-center gap-1">
                                {[...Array(5)].map((_, i) => (
                                    <Star
                                        key={i}
                                        size={16}
                                        className={i < formData.rating! ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}
                                    />
                                ))}
                            </div>
                        ) : (
                            <p className="text-gray-400">-</p>
                        )}
                    </div>
                </div>

                {/* Resume Button */}
                {formData.resumeUrl && (
                    <div className="pt-2">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onViewResume?.();
                            }}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-medium shadow-sm"
                        >
                            <FileText size={14} />
                            {t('recruitment.basicInfo.viewResume')}
                        </button>
                    </div>
                )}
            </div>

            {/* Contact Information */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                    <User size={14} /> {t('recruitment.basicInfo.contactInformation')}
                </h3>

                {isEditMode ? (
                    /* Edit Mode - Input Fields */
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Email */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-2">
                                    <Mail size={14} className="text-blue-600" />
                                    {t('recruitment.basicInfo.email')}
                                </label>
                                <input
                                    type="email"
                                    value={formData.email || ''}
                                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                    placeholder={t('recruitment.basicInfo.placeholder.email')}
                                />
                            </div>

                            {/* Phone */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-2">
                                    <Phone size={14} className="text-green-600" />
                                    {t('recruitment.basicInfo.phone')}
                                </label>
                                <input
                                    type="text"
                                    value={formData.phone || ''}
                                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                    placeholder={t('recruitment.basicInfo.placeholder.phone')}
                                />
                            </div>

                            {/* Age */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-2">
                                    <User size={14} className="text-purple-600" />
                                    {t('recruitment.basicInfo.age')}
                                </label>
                                <input
                                    type="number"
                                    min="16"
                                    max="100"
                                    value={formData.age || ''}
                                    onChange={e => setFormData({ ...formData, age: e.target.value ? parseInt(e.target.value) : undefined })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                    placeholder={t('recruitment.basicInfo.placeholder.age')}
                                />
                            </div>

                            {/* Gender */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-2">
                                    <User size={14} className="text-pink-600" />
                                    {t('recruitment.basicInfo.gender')}
                                </label>
                                <select
                                    value={formData.gender || ''}
                                    onChange={e => setFormData({ ...formData, gender: e.target.value as any })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                >
                                    <option value="">{t('recruitment.basicInfo.genderOptions.notSpecified')}</option>
                                    <option value="Male">{t('recruitment.basicInfo.genderOptions.male')}</option>
                                    <option value="Female">{t('recruitment.basicInfo.genderOptions.female')}</option>
                                    <option value="Other">{t('recruitment.basicInfo.genderOptions.other')}</option>
                                    <option value="Prefer not to say">{t('recruitment.basicInfo.genderOptions.preferNotToSay')}</option>
                                </select>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* Read-Only Mode - Cards */
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Email */}
                        {formData.email && (
                            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                                <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                                    <Mail size={18} className="text-blue-600" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="text-xs font-medium text-gray-500 mb-0.5">{t('recruitment.basicInfo.email')}</div>
                                    <div className="text-sm font-medium text-gray-900 truncate">{formData.email}</div>
                                </div>
                            </div>
                        )}

                        {/* Phone */}
                        {formData.phone && (
                            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                                <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                                    <Phone size={18} className="text-green-600" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="text-xs font-medium text-gray-500 mb-0.5">{t('recruitment.basicInfo.phone')}</div>
                                    <div className="text-sm font-medium text-gray-900 truncate">{formData.phone}</div>
                                </div>
                            </div>
                        )}

                        {/* Age */}
                        {formData.age && (
                            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                                <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                                    <User size={18} className="text-purple-600" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="text-xs font-medium text-gray-500 mb-0.5">{t('recruitment.basicInfo.age')}</div>
                                    <div className="text-sm font-medium text-gray-900">{formData.age} {t('recruitment.basicInfo.years')}</div>
                                </div>
                            </div>
                        )}

                        {/* Gender */}
                        {formData.gender && (
                            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                                <div className="w-10 h-10 rounded-full bg-pink-100 flex items-center justify-center flex-shrink-0">
                                    <User size={18} className="text-pink-600" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="text-xs font-medium text-gray-500 mb-0.5">{t('recruitment.basicInfo.gender')}</div>
                                    <div className="text-sm font-medium text-gray-900">{formData.gender}</div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Lifecycle Management */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                    <TrendingUp size={14} /> {t('recruitment.basicInfo.candidateLifecycle') || 'Candidate Lifecycle'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Next Action</label>
                        <input
                            type="text"
                            value={formData.nextAction || ''}
                            onChange={e => setFormData({ ...formData, nextAction: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                            placeholder="e.g. Schedule technical interview"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Next Action Due</label>
                        <input
                            type="date"
                            value={formData.nextActionDueAt ? String(formData.nextActionDueAt).slice(0, 10) : ''}
                            onChange={e => setFormData({ ...formData, nextActionDueAt: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Source Channel</label>
                        <input
                            type="text"
                            value={formData.sourceChannel || ''}
                            onChange={e => setFormData({ ...formData, sourceChannel: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                            placeholder="e.g. LinkedIn / Referral / Job Board"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Offer Status</label>
                        <select
                            value={formData.offerStatus || 'None'}
                            onChange={e => setFormData({ ...formData, offerStatus: e.target.value as Candidate['offerStatus'] })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        >
                            <option value="None">None</option>
                            <option value="Pending">Pending</option>
                            <option value="Accepted">Accepted</option>
                            <option value="Declined">Declined</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Joined Date</label>
                        <input
                            type="date"
                            value={formData.joinedAt ? String(formData.joinedAt).slice(0, 10) : ''}
                            onChange={e => setFormData({ ...formData, joinedAt: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        />
                    </div>
                    <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Rejection Reason</label>
                        <textarea
                            value={formData.rejectionReason || ''}
                            onChange={e => setFormData({ ...formData, rejectionReason: e.target.value })}
                            rows={2}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-y"
                            placeholder="Why candidate was rejected or declined"
                        />
                    </div>
                </div>
            </div>

            {/* Skills */}
            {formData.skills && formData.skills.trim() && (
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <Award size={14} /> {t('recruitment.basicInfo.skillsExpertise')}
                    </h3>

                    <div className="flex flex-wrap gap-2">
                        {formData.skills.split(',').map((skill, idx) => skill.trim()).filter(Boolean).map((skill, idx) => (
                            <span
                                key={idx}
                                className={`inline-flex items-center px-3 py-1.5 rounded-lg text-sm font-medium ${idx % 5 === 0 ? 'bg-blue-100 text-blue-700 border border-blue-200' :
                                    idx % 5 === 1 ? 'bg-green-100 text-green-700 border border-green-200' :
                                        idx % 5 === 2 ? 'bg-purple-100 text-purple-700 border border-purple-200' :
                                            idx % 5 === 3 ? 'bg-orange-100 text-orange-700 border border-orange-200' :
                                                'bg-pink-100 text-pink-700 border border-pink-200'
                                    }`}
                            >
                                {skill}
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {/* Summary/Notes */}
            {formData.notes && formData.notes.trim() && (
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <MessageSquare size={14} /> {t('recruitment.basicInfo.summary')}
                    </h3>

                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                        {formData.notes}
                    </p>
                </div>
            )}
        </div>
    );
};

export default BasicInfoTab;
