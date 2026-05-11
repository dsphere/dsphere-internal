
import React, { useState, useEffect, useRef } from 'react';
import { Save, Briefcase } from 'lucide-react';
import { JobPosting } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import { reportUsage } from '../../utils/reportUsage';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import RichTextEditor from '../uicontrols/RichTextEditor';
import CopyLinkButton from '../uicontrols/CopyLinkButton';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface JobDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    job?: JobPosting;
    onSave: () => void;
}

const JobDrawer: React.FC<JobDrawerProps> = ({ isOpen, onClose, job, onSave }) => {
    const { t } = useLanguage();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const lastSyncedJobIdRef = useRef<string | null>(null);
    const [formData, setFormData] = useState<Partial<JobPosting>>({
        title: '',
        department: '',
        location: '',
        type: 'Full-time',
        status: 'Open',
        description: '',
        requirements: '',
        salaryRange: ''
    });
    const [loading, setLoading] = useState(false);
    const [teams, setTeams] = useState<{ id: number, name: string }[]>([]);

    useEffect(() => {
        const fetchTeams = async () => {
            try {
                const res = await fetch('/api/teams');
                if (res.ok) {
                    const data = await res.json();
                    setTeams(data);
                }
            } catch (error) {
                console.error('Failed to fetch teams', error);
            }
        };
        fetchTeams();
    }, []);

    useEffect(() => {
        if (!isOpen) {
            lastSyncedJobIdRef.current = null;
            return;
        }
        const incomingId = job?.id ?? null;
        if (lastSyncedJobIdRef.current === incomingId) return;

        if (job) {
            setFormData({ ...job });
            lastSyncedJobIdRef.current = job.id;
        } else {
            setFormData({
                title: '',
                department: '',
                location: '',
                type: 'Full-time',
                status: 'Open',
                description: '',
                requirements: '',
                salaryRange: ''
            });
            lastSyncedJobIdRef.current = null;
        }
    }, [job, isOpen]);

    const handleSubmit = async () => {
        setLoading(true);
        try {
            const url = job ? `/api/recruitment/jobs/${job.id}` : `/api/recruitment/jobs`;
            const method = job ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });

            if (!res.ok) throw new Error(t('recruitment.notification.saveJobFailed'));

            reportUsage('RECRUITMENT', job ? 'edit' : 'create');
            onSave();
            onClose();
        } catch (error) {
            console.error(error);
            showError(t('recruitment.notification.saveJobFailed'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={job ? t('recruitment.jobDrawer.editTitle') : t('recruitment.jobDrawer.createTitle')}
                headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Briefcase size={22} className="text-white" /></div>}
                headerActions={job ? <CopyLinkButton className="text-white hover:bg-white/20" /> : undefined}
                widthClass="MiddleDrawerWidth"
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('recruitment.common.cancel'),
                        onClick: onClose,
                        variant: 'secondary',
                    },
                    {
                        id: 'save',
                        label: loading ? t('recruitment.common.saving') : t('recruitment.jobDrawer.saveBtn'),
                        onClick: handleSubmit,
                        disabled: loading,
                        icon: <Save size={18} />,
                        variant: 'primary',
                    },
                ]}
            >
                <div className="flex-1 overflow-y-auto bg-gray-50/50 p-5 space-y-4">
                    {/* Job Title Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.title')}</label>
                        <input
                            type="text"
                            required
                            value={formData.title || ''}
                            onChange={e => setFormData({ ...formData, title: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder={t('recruitment.jobDrawer.placeholder.title')}
                        />
                    </div>

                    {/* Department & Location Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Location & Department</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.department')}</label>
                                <select
                                    value={formData.department || ''}
                                    onChange={e => setFormData({ ...formData, department: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                >
                                    <option value="">{t('recruitment.jobDrawer.placeholder.department')}</option>
                                    {teams.map(team => (
                                        <option key={team.id} value={team.name}>{team.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.location')}</label>
                                <input
                                    type="text"
                                    value={formData.location || ''}
                                    onChange={e => setFormData({ ...formData, location: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder={t('recruitment.jobDrawer.placeholder.location')}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Type & Status Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Job Type & Status</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.type')}</label>
                                <select
                                    value={formData.type || 'Full-time'}
                                    onChange={e => setFormData({ ...formData, type: e.target.value as any })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                >
                                    <option value="Full-time">{t('recruitment.options.fullTime')}</option>
                                    <option value="Part-time">{t('recruitment.options.partTime')}</option>
                                    <option value="Contract">{t('recruitment.options.contract')}</option>
                                    <option value="Internship">{t('recruitment.options.internship')}</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.status')}</label>
                                <select
                                    value={formData.status || 'Open'}
                                    onChange={e => setFormData({ ...formData, status: e.target.value as any })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                >
                                    <option value="Open">{t('recruitment.options.status.open')}</option>
                                    <option value="Closed">{t('recruitment.options.status.closed')}</option>
                                    <option value="Draft">{t('recruitment.options.status.draft')}</option>
                                    <option value="On Hold">{t('recruitment.options.status.onHold')}</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Salary Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.salaryRange')}</label>
                        <input
                            type="text"
                            value={formData.salaryRange || ''}
                            onChange={e => setFormData({ ...formData, salaryRange: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder={t('recruitment.jobDrawer.placeholder.salary')}
                        />
                    </div>

                    {/* Description Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.description')}</label>
                        <RichTextEditor
                            value={formData.description || ''}
                            onChange={(value) => setFormData({ ...formData, description: value })}
                            placeholder={t('recruitment.jobDrawer.placeholder.description')}
                            className="min-h-[200px]"
                        />
                    </div>

                    {/* Requirements Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.jobDrawer.field.requirements')}</label>
                        <textarea
                            rows={4}
                            value={formData.requirements || ''}
                            onChange={e => setFormData({ ...formData, requirements: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder={t('recruitment.jobDrawer.placeholder.requirements')}
                        />
                    </div>
                </div>
            </StandardDrawer>

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default JobDrawer;
