import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Trash2, X, Mic, StopCircle, FileText } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useDialog } from '../../hooks/useDialog';
import { api } from '../../services/api';
import DatePicker from '../uicontrols/DatePicker';
import MemberMultiSelect, { Member } from '../uicontrols/MemberMultiSelect';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import EmailVerificationDialog from '../uicontrols/EmailVerificationDialog';
import { Contact } from '../../types';
import CustomerContactMultiSelect from '../uicontrols/CustomerContactMultiSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';

interface MeetingMinutesRecord {
    id: string;
    projectId: string;
    subject: string;
    meetingDate: string;
    attendeeMemberIds: (number | string)[];
    attendeeMemberNames?: string[];
    customerContactIds: string[];
    customerContactNames?: string[];
    summary: string;
    audioFiles?: Array<{
        url: string;
        name?: string;
        durationSec?: number | null;
        sizeBytes?: number | null;
        mimeType?: string;
    }>;
    audioUrl?: string;
    audioName?: string;
    audioDurationSec?: number | null;
    audioSizeBytes?: number | null;
    audioMimeType?: string;
}

interface MeetingAudioFile {
    url: string;
    name: string;
    durationSec?: number | null;
    sizeBytes?: number | null;
    mimeType?: string;
}

interface ProjectDrawerMeetingMinutesProps {
    projectId: string;
    members: Member[];
    contacts: Contact[];
}

const toPlainText = (value?: string) => {
    const raw = value || '';
    let decoded = raw;
    if (typeof window !== 'undefined') {
        const textarea = document.createElement('textarea');
        textarea.innerHTML = raw;
        decoded = textarea.value;
    }
    return decoded.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
};

const normalizeAudioFiles = (record?: Partial<MeetingMinutesRecord> | null): MeetingAudioFile[] => {
    if (!record) return [];
    const fromArray = Array.isArray(record.audioFiles)
        ? record.audioFiles
            .map((item) => ({
                url: String(item?.url || '').trim(),
                name: String(item?.name || '').trim(),
                durationSec: item?.durationSec ?? null,
                sizeBytes: item?.sizeBytes ?? null,
                mimeType: String(item?.mimeType || '').trim()
            }))
            .filter((item) => item.url)
        : [];
    if (fromArray.length > 0) return fromArray;

    const legacyUrl = String(record.audioUrl || '').trim();
    if (!legacyUrl) return [];
    return [{
        url: legacyUrl,
        name: String(record.audioName || '').trim(),
        durationSec: record.audioDurationSec ?? null,
        sizeBytes: record.audioSizeBytes ?? null,
        mimeType: String(record.audioMimeType || '').trim()
    }];
};

const extractOssObjectKey = (value?: string): string => {
    const raw = String(value || '').trim();
    if (!raw) return '';

    if (raw.startsWith('/api/oss/proxy?')) {
        try {
            const parsed = new URL(raw, window.location.origin);
            const key = parsed.searchParams.get('key');
            return key ? decodeURIComponent(key) : '';
        } catch {
            return '';
        }
    }

    if (/^https?:\/\//i.test(raw)) {
        try {
            const parsed = new URL(raw);
            if (parsed.hostname.includes('aliyuncs.com')) {
                return decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
            }
        } catch {
            return '';
        }
    }

    return '';
};

const ProjectDrawerMeetingMinutes: React.FC<ProjectDrawerMeetingMinutesProps> = ({ projectId, members, contacts }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [events, setEvents] = useState<MeetingMinutesRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [isRecordingOverlayOpen, setIsRecordingOverlayOpen] = useState(false);
    const [isDeleteVerificationOpen, setIsDeleteVerificationOpen] = useState(false);
    const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
    const [recordedAudioUrl, setRecordedAudioUrl] = useState('');
    const [recordSeconds, setRecordSeconds] = useState(0);
    const [realtimeWaveBars, setRealtimeWaveBars] = useState<number[]>(
        Array.from({ length: 36 }, () => 0.12)
    );
    const [isUploadingAudio, setIsUploadingAudio] = useState(false);
    const [formData, setFormData] = useState({
        subject: '',
        date: '',
        attendeeIds: [] as (number | string)[],
        contactIds: [] as string[],
        summary: '',
        audioFiles: [] as MeetingAudioFile[],
        audioUrl: '',
        audioName: '',
        audioDurationSec: null as number | null,
        audioSizeBytes: null as number | null,
        audioMimeType: ''
    });
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const recorderChunksRef = useRef<BlobPart[]>([]);
    const recordingTimerRef = useRef<number | null>(null);
    const recordingSecondsRef = useRef(0);
    const audioContextRef = useRef<AudioContext | null>(null);
    const analyserRef = useRef<AnalyserNode | null>(null);
    const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const waveAnimationFrameRef = useRef<number | null>(null);
    const carryRecordedAudioToNewDrawerRef = useRef(false);
    const audioUploadInputRef = useRef<HTMLInputElement | null>(null);

    const scheduleEventId = searchParams.get('scheduleEventId');
    const newEventDateStr = searchParams.get('newEventDate');
    const shouldAutoRecord = searchParams.get('recordMeeting') === '1';
    const isCalendarReadonly = searchParams.get('calendarReadonly') === '1';
    const isDrawerOpen = scheduleEventId !== null;
    const currentUserName = String((user as any)?.name || '').trim() || t('common.unknown');
    const currentUserEmail = String((user as any)?.email || '').trim().toLowerCase();
    const resolvedCurrentMemberId = useMemo(() => {
        if (!user || members.length === 0) return null;

        const userId = String((user as any)?.id || '').trim();
        if (userId) {
            const byId = members.find((m) => String(m.id) === userId);
            if (byId) return byId.id;
        }

        if (currentUserEmail) {
            const byEmail = members.find((m) => String(m.email || '').trim().toLowerCase() === currentUserEmail);
            if (byEmail) return byEmail.id;
        }

        const normalizedName = String((user as any)?.name || '').trim().toLowerCase();
        if (normalizedName) {
            const byName = members.find((m) => String(m.name || '').trim().toLowerCase() === normalizedName);
            if (byName) return byName.id;
        }

        return null;
    }, [members, user, currentUserEmail]);

    const resetWaveBars = () => {
        setRealtimeWaveBars(Array.from({ length: 36 }, () => 0.12));
    };

    const stopVolumeVisualization = () => {
        if (waveAnimationFrameRef.current) {
            window.cancelAnimationFrame(waveAnimationFrameRef.current);
            waveAnimationFrameRef.current = null;
        }
        if (sourceNodeRef.current) {
            try {
                sourceNodeRef.current.disconnect();
            } catch (e) {
                // noop
            }
            sourceNodeRef.current = null;
        }
        analyserRef.current = null;
        if (audioContextRef.current) {
            const ctx = audioContextRef.current;
            audioContextRef.current = null;
            void ctx.close().catch(() => undefined);
        }
    };

    const startVolumeVisualization = async (stream: MediaStream) => {
        stopVolumeVisualization();
        if (typeof window === 'undefined') return;
        const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextCtor) return;

        const audioContext: AudioContext = new AudioContextCtor();
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.85;
        const source = audioContext.createMediaStreamSource(stream);
        source.connect(analyser);

        audioContextRef.current = audioContext;
        analyserRef.current = analyser;
        sourceNodeRef.current = source;

        const data = new Uint8Array(analyser.fftSize);
        const animate = () => {
            const activeAnalyser = analyserRef.current;
            if (!activeAnalyser) return;
            activeAnalyser.getByteTimeDomainData(data);

            let sumSquares = 0;
            for (let i = 0; i < data.length; i += 1) {
                const normalized = (data[i] - 128) / 128;
                sumSquares += normalized * normalized;
            }
            const rms = Math.sqrt(sumSquares / data.length);
            const level = Math.max(0.02, Math.min(1, rms * 2.8));

            setRealtimeWaveBars((prev) => prev.map((_, idx) => {
                const phase = Date.now() / 140 + idx * 0.62;
                const wobble = Math.sin(phase) * 0.07 + 0.08;
                const jitter = Math.random() * 0.06;
                return Math.max(0.1, Math.min(1, level * 0.9 + wobble + jitter));
            }));

            waveAnimationFrameRef.current = window.requestAnimationFrame(animate);
        };
        waveAnimationFrameRef.current = window.requestAnimationFrame(animate);
    };

    const meetingEvents = useMemo(() => events, [events]);

    const editingEvent = useMemo(
        () => scheduleEventId && scheduleEventId !== 'new'
            ? meetingEvents.find((e) => e.id === scheduleEventId) || null
            : null,
        [meetingEvents, scheduleEventId]
    );

    const selectedDate = useMemo(
        () => newEventDateStr ? new Date(newEventDateStr) : null,
        [newEventDateStr]
    );

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) next.delete(key);
                else next.set(key, value);
            });
            return next;
        }, { replace: true });
    };

    useEffect(() => {
        loadEvents();
    }, [projectId]);

    useEffect(() => {
        if (!isDrawerOpen) {
            setIsEditorOpen(false);
            return;
        }

        if (recordingTimerRef.current) {
            window.clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordSeconds(0);
        recordingSecondsRef.current = 0;

        const shouldReuseRecordedAudio = scheduleEventId === 'new' && carryRecordedAudioToNewDrawerRef.current && !!recordedAudioBlob;
        const existingAudioFiles = normalizeAudioFiles(editingEvent);
        if (!shouldReuseRecordedAudio) {
            setRecordedAudioBlob(null);
            setRecordedAudioUrl('');
        }

        setFormData((prev) => ({
            subject: editingEvent?.subject || '',
            date: editingEvent?.meetingDate || (selectedDate ? selectedDate.toISOString().split('T')[0] : ''),
            attendeeIds: editingEvent?.attendeeMemberIds
                || (resolvedCurrentMemberId !== null ? [resolvedCurrentMemberId] : []),
            contactIds: editingEvent?.customerContactIds || [],
            summary: editingEvent?.summary || '',
            audioFiles: shouldReuseRecordedAudio ? prev.audioFiles : existingAudioFiles,
            audioUrl: shouldReuseRecordedAudio ? prev.audioUrl : (editingEvent?.audioUrl || ''),
            audioName: shouldReuseRecordedAudio ? prev.audioName : (editingEvent?.audioName || ''),
            audioDurationSec: shouldReuseRecordedAudio ? prev.audioDurationSec : (editingEvent?.audioDurationSec ?? null),
            audioSizeBytes: shouldReuseRecordedAudio ? prev.audioSizeBytes : (editingEvent?.audioSizeBytes ?? null),
            audioMimeType: shouldReuseRecordedAudio ? prev.audioMimeType : (editingEvent?.audioMimeType || '')
        }));
        carryRecordedAudioToNewDrawerRef.current = false;
        setIsEditorOpen(true);
    }, [isDrawerOpen, editingEvent, selectedDate, recordedAudioBlob, scheduleEventId, resolvedCurrentMemberId]);

    useEffect(() => {
        return () => {
            if (recordingTimerRef.current) {
                window.clearInterval(recordingTimerRef.current);
                recordingTimerRef.current = null;
            }
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                mediaRecorderRef.current.stop();
            }
            if (mediaStreamRef.current) {
                mediaStreamRef.current.getTracks().forEach((track) => track.stop());
                mediaStreamRef.current = null;
            }
            stopVolumeVisualization();
            resetWaveBars();
            if (recordedAudioUrl) {
                URL.revokeObjectURL(recordedAudioUrl);
            }
        };
    }, [recordedAudioUrl]);

    const formatDuration = (seconds?: number | null) => {
        if (!seconds || seconds <= 0) return '00:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    const resolveAudioPlaybackUrl = (storedAudioUrl?: string) => {
        const raw = String(storedAudioUrl || '').trim();
        if (!raw) return '';
        const ossKey = extractOssObjectKey(raw);
        if (ossKey) return `/api/oss/proxy?key=${encodeURIComponent(ossKey)}`;
        if (
            raw.startsWith('http://') ||
            raw.startsWith('https://') ||
            raw.startsWith('/api/') ||
            raw.startsWith('blob:')
        ) return raw;
        return `/api/oss/proxy?key=${encodeURIComponent(raw)}`;
    };

    const handleUploadAudioFiles = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setIsUploadingAudio(true);
        try {
            const uploadedFiles: MeetingAudioFile[] = [];
            for (const file of Array.from(files)) {
                const uploaded = await api.uploadFile(file, 'meeting-recordings');
                const uploadedUrl = String(uploaded?.filePath || uploaded?.ossUrl || uploaded?.url || '').trim();
                if (!uploadedUrl) continue;
                uploadedFiles.push({
                    url: uploadedUrl,
                    name: String(uploaded?.fileName || file.name || ''),
                    durationSec: null,
                    sizeBytes: Number(uploaded?.fileSize ?? file.size ?? 0) || null,
                    mimeType: String(uploaded?.fileType || file.type || '')
                });
            }
            if (uploadedFiles.length > 0) {
                setFormData((prev) => ({
                    ...prev,
                    audioFiles: [...prev.audioFiles, ...uploadedFiles]
                }));
            }
        } catch (error) {
            console.error('Failed to upload audio files:', error);
            showDialog(
                t('common.error'),
                t('project.meetingMinutes.alert.uploadFailed'),
                'danger',
                closeDialog,
                t('dialog.ok.btn')
            );
        } finally {
            setIsUploadingAudio(false);
            if (audioUploadInputRef.current) {
                audioUploadInputRef.current.value = '';
            }
        }
    };

    const getPreferredRecorderMimeType = () => {
        if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
        const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
        return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
    };

    const startRecording = async () => {
        try {
            if (typeof window === 'undefined' || !window.navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
                showDialog(
                    t('dialog.warning.title'),
                    t('project.meetingMinutes.alert.recordNotSupported'),
                    'warning',
                    closeDialog,
                    t('dialog.ok.btn')
                );
                return;
            }

            if (recordedAudioUrl) {
                URL.revokeObjectURL(recordedAudioUrl);
            }
            setRecordedAudioBlob(null);
            setRecordedAudioUrl('');
            setRecordSeconds(0);
            recordingSecondsRef.current = 0;

            const stream = await window.navigator.mediaDevices.getUserMedia({ audio: true });
            mediaStreamRef.current = stream;
            recorderChunksRef.current = [];
            await startVolumeVisualization(stream);

            const mimeType = getPreferredRecorderMimeType();
            const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
            mediaRecorderRef.current = recorder;

            recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                    recorderChunksRef.current.push(event.data);
                }
            };

            recorder.onstop = () => {
                const blob = new Blob(recorderChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
                const previewUrl = URL.createObjectURL(blob);
                setRecordedAudioBlob(blob);
                setRecordedAudioUrl(previewUrl);
                const generatedName = `meeting-recording-${Date.now()}`;
                setFormData((prev) => ({
                    ...prev,
                    audioUrl: '',
                    audioName: generatedName,
                    audioDurationSec: recordingSecondsRef.current,
                    audioSizeBytes: blob.size,
                    audioMimeType: blob.type || 'audio/webm'
                }));
                if (mediaStreamRef.current) {
                    mediaStreamRef.current.getTracks().forEach((track) => track.stop());
                    mediaStreamRef.current = null;
                }
                stopVolumeVisualization();
                resetWaveBars();
            };

            recorder.start();
            setIsRecording(true);
            if (recordingTimerRef.current) {
                window.clearInterval(recordingTimerRef.current);
            }
            recordingTimerRef.current = window.setInterval(() => {
                setRecordSeconds((prev) => {
                    const next = prev + 1;
                    recordingSecondsRef.current = next;
                    return next;
                });
            }, 1000);
        } catch (error: any) {
            stopVolumeVisualization();
            resetWaveBars();
            console.error('Failed to start meeting recording:', error);
            showDialog(
                t('dialog.warning.title'),
                t('project.meetingMinutes.alert.micDenied'),
                'warning',
                closeDialog,
                t('dialog.ok.btn')
            );
        }
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
        }
        setIsRecording(false);
        stopVolumeVisualization();
        if (recordingTimerRef.current) {
            window.clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
        }
    };

    const removeRecording = () => {
        if (isRecording) stopRecording();
        const previewUrlToRemove = recordedAudioUrl;
        if (recordedAudioUrl) {
            URL.revokeObjectURL(recordedAudioUrl);
        }
        setRecordedAudioBlob(null);
        setRecordedAudioUrl('');
        setRecordSeconds(0);
        resetWaveBars();
        recordingSecondsRef.current = 0;
        setFormData((prev) => ({
            ...prev,
            audioFiles: previewUrlToRemove
                ? prev.audioFiles.filter((file) => file.url !== previewUrlToRemove)
                : prev.audioFiles,
            audioUrl: '',
            audioName: '',
            audioDurationSec: null,
            audioSizeBytes: null,
            audioMimeType: ''
        }));
    };

    const loadEvents = async () => {
        try {
            setLoading(true);
            const data = await api.getMeetingMinutes(projectId);
            setEvents(data || []);
        } catch (error) {
            console.error('Failed to load meeting minutes:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!formData.subject.trim() || !formData.date) {
            showDialog(
                t('dialog.warning.title'),
                t('project.meetingMinutes.alert.required'),
                'warning',
                closeDialog,
                t('dialog.ok.btn')
            );
            return;
        }

        setIsSaving(true);
        try {
            let audioFiles = [...formData.audioFiles];

            if (recordedAudioBlob) {
                setIsUploadingAudio(true);
                try {
                    const fallbackExt = recordedAudioBlob.type.includes('mp4') ? 'm4a' : 'webm';
                    const fileName = `meeting-recording-${Date.now()}.${fallbackExt}`;
                    const audioFile = new File([recordedAudioBlob], fileName, {
                        type: recordedAudioBlob.type || 'audio/webm'
                    });
                    const uploaded = await api.uploadFile(audioFile, 'meeting-recordings');
                    const uploadedUrl = String(uploaded?.filePath || uploaded?.ossUrl || uploaded?.url || '').trim();
                    if (uploadedUrl) {
                        audioFiles.push({
                            url: uploadedUrl,
                            name: String(uploaded?.fileName || fileName),
                            durationSec: formData.audioDurationSec ?? recordSeconds,
                            sizeBytes: Number(uploaded?.fileSize ?? recordedAudioBlob.size),
                            mimeType: String(uploaded?.fileType || audioFile.type || '')
                        });
                    }
                } catch (uploadError) {
                    console.error('Failed to upload meeting recording:', uploadError);
                    showDialog(
                        t('common.error'),
                        t('project.meetingMinutes.alert.uploadFailed'),
                        'danger',
                        closeDialog,
                        t('dialog.ok.btn')
                    );
                    return;
                } finally {
                    setIsUploadingAudio(false);
                }
            }

            const payload = {
                subject: formData.subject.trim(),
                meetingDate: formData.date,
                attendeeMemberIds: formData.attendeeIds,
                customerContactIds: formData.contactIds,
                summary: formData.summary,
                todoItems: [],
                audioFiles
            };

            if (editingEvent?.id) {
                const updated = await api.updateMeetingMinutes(editingEvent.id, payload);
                setEvents(prev => prev.map(e => e.id === editingEvent.id ? updated : e));
            } else {
                const created = await api.createMeetingMinutes(projectId, payload);
                setEvents(prev => [...prev, created]);
            }
            updateParams({ scheduleEventId: null, newEventDate: null, recordMeeting: null });
        } catch (error) {
            console.error('Failed to save meeting minute', error);
            showDialog(
                t('common.error'),
                t('project.meetingMinutes.alert.saveFailed'),
                'danger',
                closeDialog,
                t('dialog.ok.btn')
            );
        } finally {
            setIsSaving(false);
        }
    };

    const handleEdit = (event: MeetingMinutesRecord) => {
        updateParams({ scheduleEventId: event.id, calendarReadonly: null });
    };

    const handleOpenDeleteVerification = () => {
        const email = String((user as any)?.email || '').trim();
        if (!editingEvent?.id) return;
        if (!email) {
            showDialog(
                t('dialog.warning.title'),
                t('verification.emailNotFound') || 'User email not found',
                'warning',
                closeDialog,
                t('dialog.ok.btn')
            );
            return;
        }
        setIsDeleteVerificationOpen(true);
    };

    const handleSendDeleteCode = async () => {
        const email = String((user as any)?.email || '').trim();
        if (!email || !editingEvent?.id) {
            throw new Error('User email not found');
        }
        await api.sendActionCode(email, `Meeting Minutes Deletion: ${editingEvent.subject || editingEvent.id}`);
    };

    const handleVerifyAndDelete = async (code: string) => {
        const email = String((user as any)?.email || '').trim();
        if (!email || !editingEvent?.id) {
            throw new Error('User email not found');
        }
        try {
            await api.verifyActionCode(email, code);
            await api.deleteMeetingMinutes(editingEvent.id);
            setEvents(prev => prev.filter(e => e.id !== editingEvent.id));
            setIsDeleteVerificationOpen(false);
            handleCloseEditor();
        } catch (error) {
            console.error('Failed to verify/delete meeting minute:', error);
            showDialog(
                t('common.error'),
                t('verification.invalidCode') || t('project.schedule.alert.deleteFailed'),
                'danger',
                closeDialog,
                t('dialog.ok.btn')
            );
            throw error;
        }
    };

    const handleCloseEditor = () => {
        updateParams({ scheduleEventId: null, newEventDate: null, recordMeeting: null, calendarReadonly: null });
    };

    const handleCloseRecordingOverlay = () => {
        if (isRecording) stopRecording();
        removeRecording();
        setIsRecordingOverlayOpen(false);
        updateParams({ recordMeeting: null });
    };

    const handleUseRecordingToCreateMeeting = () => {
        carryRecordedAudioToNewDrawerRef.current = true;
        setIsRecordingOverlayOpen(false);
        updateParams({
            scheduleEventId: 'new',
            newEventDate: new Date().toISOString(),
            recordMeeting: null
        });
    };

    useEffect(() => {
        if (!shouldAutoRecord) return;
        if (isEditorOpen) return;
        if (isRecordingOverlayOpen) return;

        removeRecording();
        setIsRecordingOverlayOpen(true);
        updateParams({ recordMeeting: null });
        void startRecording();
    }, [shouldAutoRecord, isEditorOpen, isRecordingOverlayOpen]);

    return (
        <>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                                <th className="px-6 py-4 font-medium whitespace-nowrap w-[28rem] min-w-[28rem]">{t('project.meetingMinutes.table.title')}</th>
                                <th className="px-6 py-4 font-medium whitespace-nowrap">{t('project.meetingMinutes.table.date')}</th>
                                <th className="px-6 py-4 font-medium whitespace-nowrap">{t('project.meetingMinutes.form.attendees')}</th>
                                <th className="px-6 py-4 font-medium whitespace-nowrap">{t('project.meetingMinutes.form.contacts')}</th>
                                <th className="px-6 py-4 font-medium whitespace-nowrap">{t('project.meetingMinutes.table.summary')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {loading ? (
                                <tr>
                                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">{t('project.schedule.loading')}</td>
                                </tr>
                            ) : meetingEvents.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">{t('project.meetingMinutes.empty')}</td>
                                </tr>
                            ) : (
                                meetingEvents.map((event) => (
                                    <tr
                                        key={event.id}
                                        onClick={() => handleEdit(event)}
                                        className="hover:bg-blue-50/30 transition-colors group cursor-pointer"
                                    >
                                        <td className="px-6 py-4 w-[28rem] min-w-[28rem]">
                                            <div className="font-medium text-gray-900">{event.subject}</div>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-600 whitespace-nowrap">
                                            {event.meetingDate}
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-600">
                                            <p className="line-clamp-2">
                                                {event.attendeeMemberNames?.length
                                                    ? event.attendeeMemberNames.join(', ')
                                                    : event.attendeeMemberIds?.length
                                                        ? event.attendeeMemberIds.join(', ')
                                                        : '-'}
                                            </p>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-600">
                                            <p className="line-clamp-2">
                                                {event.customerContactNames?.length
                                                    ? event.customerContactNames.join(', ')
                                                    : event.customerContactIds?.length
                                                        ? event.customerContactIds.join(', ')
                                                        : '-'}
                                            </p>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-600">
                                            <p className="line-clamp-2">{toPlainText(event.summary) || '-'}</p>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {isRecordingOverlayOpen && (
                <>
                    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-40" onClick={handleCloseRecordingOverlay} />
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="w-full max-w-4xl rounded-2xl border border-white/10 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white shadow-2xl overflow-hidden">
                            <div className="px-8 py-6 border-b border-white/10 flex items-center justify-between">
                                <div>
                                    <h3 className="text-2xl font-semibold">{t('project.meetingMinutes.form.recording')}</h3>
                                    <p className="text-sm text-indigo-200 mt-1">{t('project.meetingMinutes.subtitle')}</p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/10">
                                        {(() => {
                                            const recUrl = getPrivateAvatarProxyUrl((user as any)?.avatarUrl || (user as any)?.avatar);
                                            const recInitials = currentUserName.slice(0, 2).toUpperCase();
                                            return recUrl && recUrl.length > 10 ? (
                                                <img
                                                    src={recUrl}
                                                    alt={currentUserName}
                                                    className="w-7 h-7 rounded-full object-cover border border-white/20"
                                                />
                                            ) : (
                                                <div className="w-7 h-7 rounded-full bg-indigo-500 text-white text-[10px] font-semibold flex items-center justify-center border border-white/20">
                                                    {recInitials}
                                                </div>
                                            );
                                        })()}
                                        <span className="text-sm text-indigo-100">{currentUserName}</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleCloseRecordingOverlay}
                                        className="p-2 rounded-full hover:bg-white/10 transition-colors"
                                    >
                                        <X size={22} />
                                    </button>
                                </div>
                            </div>
                            <div className="px-8 py-10 flex flex-col items-center justify-center gap-6 min-h-[420px]">
                                <div className="relative">
                                    <div className={`w-28 h-28 rounded-full flex items-center justify-center ${isRecording ? 'bg-red-500/20 ring-8 ring-red-500/30 animate-pulse' : 'bg-white/10'}`}>
                                        {isRecording ? <StopCircle size={44} className="text-red-300" /> : <Mic size={44} className="text-indigo-200" />}
                                    </div>
                                </div>
                                <div className="w-full max-w-2xl h-20 rounded-xl border border-white/10 bg-black/20 px-4 py-3 flex items-end gap-1 overflow-hidden">
                                    {realtimeWaveBars.map((value, idx) => (
                                        <div
                                            key={idx}
                                            className={`flex-1 rounded-sm transition-all duration-75 ${isRecording ? 'bg-gradient-to-t from-cyan-400 via-indigo-400 to-fuchsia-300' : 'bg-white/20'}`}
                                            style={{ height: `${Math.round(value * 100)}%`, minHeight: '8px' }}
                                        />
                                    ))}
                                </div>
                                <div className="text-4xl font-mono tracking-widest">{formatDuration(recordSeconds)}</div>
                                <div className="flex items-center gap-3">
                                    {!isRecording ? (
                                        <button
                                            type="button"
                                            onClick={startRecording}
                                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 transition-colors"
                                        >
                                            <Mic size={16} />
                                            {recordedAudioBlob ? t('project.meetingMinutes.form.record.replace') : t('project.meetingMinutes.form.record.start')}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={stopRecording}
                                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 transition-colors"
                                        >
                                            <StopCircle size={16} />
                                            {t('project.meetingMinutes.form.record.stop')}
                                        </button>
                                    )}
                                </div>
                                {(recordedAudioUrl || formData.audioUrl) && (
                                    <div className="w-full max-w-2xl rounded-xl bg-black/20 border border-white/10 p-4">
                                        <audio controls className="w-full" src={recordedAudioUrl || resolveAudioPlaybackUrl(formData.audioUrl)} />
                                    </div>
                                )}
                            </div>
                            <div className="px-8 py-5 border-t border-white/10 flex items-center justify-end gap-3 bg-black/20">
                                <button
                                    type="button"
                                    onClick={handleCloseRecordingOverlay}
                                    className="px-4 py-2 rounded-lg border border-white/20 text-white hover:bg-white/10 transition-colors"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleUseRecordingToCreateMeeting}
                                    disabled={!recordedAudioBlob && !formData.audioUrl}
                                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {t('project.meetingMinutes.form.record.continue')}
                                </button>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {isEditorOpen && !isCalendarReadonly && (
                <StandardDrawer
                    isOpen
                    onClose={handleCloseEditor}
                    title={editingEvent?.id ? t('project.meetingMinutes.edit') : t('project.meetingMinutes.new')}
                    subtitle={t('project.meetingMinutes.subtitle')}
                    widthClass="MiddleDrawerWidth"
                    headerIcon={<FileText size={22} />}
                    footerDeleteAction={
                        editingEvent?.id
                            ? {
                                label: t('common.delete'),
                                onClick: handleOpenDeleteVerification,
                                icon: <Trash2 size={18} />,
                                variant: 'danger'
                            }
                            : undefined
                    }
                    footerRightActions={[
                        {
                            id: 'cancel',
                            label: t('common.cancel'),
                            onClick: handleCloseEditor,
                            variant: 'secondary'
                        },
                        {
                            id: 'save',
                            label: isSaving ? t('common.saving') : t('common.save'),
                            onClick: handleSave,
                            disabled: isSaving || isUploadingAudio || !formData.subject.trim() || !formData.date,
                            variant: 'primary'
                        }
                    ]}
                >
                        <div className="space-y-6">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('project.meetingMinutes.form.subject')} <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={formData.subject}
                                    onChange={(e) => setFormData(prev => ({ ...prev, subject: e.target.value }))}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                />
                            </div>

                            <DatePicker
                                label={`${t('project.meetingMinutes.form.date')} *`}
                                value={formData.date}
                                onChange={(date) => setFormData(prev => ({ ...prev, date }))}
                            />

                            <MemberMultiSelect
                                members={members}
                                selectedIds={formData.attendeeIds}
                                onChange={(ids) => setFormData(prev => ({ ...prev, attendeeIds: ids }))}
                                label={t('project.meetingMinutes.form.attendees')}
                                placeholder={t('project.meetingMinutes.form.attendeesPlaceholder')}
                            />

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('project.meetingMinutes.form.contacts')}
                                </label>
                                <CustomerContactMultiSelect
                                    contacts={contacts}
                                    selectedIds={formData.contactIds}
                                    onChange={(ids) => setFormData(prev => ({ ...prev, contactIds: ids }))}
                                    placeholder={t('project.meetingMinutes.form.contactsSearch')}
                                    searchPlaceholder={t('project.meetingMinutes.form.contactsSearch')}
                                    emptyText={t('project.meetingMinutes.form.noContacts')}
                                />
                                <p className="text-xs text-gray-500 mt-1">
                                    {formData.contactIds.length === 0
                                        ? t('project.meetingMinutes.form.contactsHint')
                                        : `${formData.contactIds.length} ${t('project.meetingMinutes.form.contactsSelected')}`}
                                </p>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('project.meetingMinutes.form.summary')}
                                </label>
                                <RichTextEditor
                                    value={formData.summary}
                                    onChange={(value) => setFormData(prev => ({ ...prev, summary: value }))}
                                    className="min-h-[180px]"
                                />
                            </div>

                            <div className="space-y-3">
                                <label className="block text-sm font-medium text-gray-700">
                                    {t('project.meetingMinutes.form.recording')}
                                </label>
                                <input
                                    ref={audioUploadInputRef}
                                    type="file"
                                    accept="audio/*"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => {
                                        void handleUploadAudioFiles(e.target.files);
                                    }}
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                    {!isRecording ? (
                                        <button
                                            type="button"
                                            onClick={startRecording}
                                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
                                        >
                                            <Mic size={14} />
                                            {recordedAudioBlob || formData.audioUrl || formData.audioFiles.length > 0
                                                ? t('project.meetingMinutes.form.record.replace')
                                                : t('project.meetingMinutes.form.record.start')}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={stopRecording}
                                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm bg-red-600 text-white hover:bg-red-700"
                                        >
                                            <StopCircle size={14} />
                                            {t('project.meetingMinutes.form.record.stop')}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => audioUploadInputRef.current?.click()}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
                                    >
                                        {t('common.upload')} ({t('common.audio')})
                                    </button>
                                    {isRecording && (
                                        <span className="text-sm text-red-600 font-medium">
                                            ● {formatDuration(recordSeconds)}
                                        </span>
                                    )}
                                    {isUploadingAudio && (
                                        <span className="text-sm text-blue-600">
                                            {t('project.meetingMinutes.form.record.uploading')}
                                        </span>
                                    )}
                                </div>
                                {(recordedAudioUrl || formData.audioUrl) && (
                                    <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                                        <audio controls className="w-full" src={recordedAudioUrl || resolveAudioPlaybackUrl(formData.audioUrl)} />
                                        <div className="text-xs text-gray-500 mt-2">
                                            {formData.audioName || t('project.meetingMinutes.form.record.defaultName')} • {formatDuration(formData.audioDurationSec)}
                                        </div>
                                    </div>
                                )}
                                {formData.audioFiles.length > 0 ? (
                                    <div className="space-y-2">
                                        {formData.audioFiles.map((audio, index) => (
                                            <div key={`${audio.url}-${index}`} className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                                                <div className="flex items-center justify-between gap-3 mb-2">
                                                    <div className="text-xs text-gray-600 truncate">
                                                        {audio.name || `${t('common.audio')} ${index + 1}`}
                                                        {audio.durationSec ? ` • ${formatDuration(audio.durationSec)}` : ''}
                                                    </div>
                                                </div>
                                                <audio controls className="w-full" src={resolveAudioPlaybackUrl(audio.url)} />
                                            </div>
                                        ))}
                                    </div>
                                ) : !recordedAudioBlob && (
                                    <p className="text-xs text-gray-500">{t('project.meetingMinutes.form.record.noAudio')}</p>
                                )}
                            </div>

                        </div>
                </StandardDrawer>
            )}

            {isEditorOpen && isCalendarReadonly && editingEvent && (
                <StandardDrawer
                    isOpen
                    onClose={handleCloseEditor}
                    title={t('project.meetingMinutes.detail') || t('common.detail')}
                    subtitle={t('project.meetingMinutes.subtitle')}
                    widthClass="MiddleDrawerWidth"
                    headerIcon={<FileText size={22} />}
                    footerRightActions={[
                        {
                            id: 'close',
                            label: t('common.close') || t('common.cancel'),
                            onClick: handleCloseEditor,
                            variant: 'secondary'
                        }
                    ]}
                >
                        <div className="space-y-5">
                            <div>
                                <div className="text-xs text-gray-500 mb-1">{t('project.meetingMinutes.form.subject')}</div>
                                <div className="text-sm font-medium text-gray-900">{editingEvent.subject || '-'}</div>
                            </div>
                            <div>
                                <div className="text-xs text-gray-500 mb-1">{t('project.meetingMinutes.form.date')}</div>
                                <div className="text-sm text-gray-800">{editingEvent.meetingDate || '-'}</div>
                            </div>
                            <div>
                                <div className="text-xs text-gray-500 mb-1">{t('project.meetingMinutes.form.attendees')}</div>
                                <div className="text-sm text-gray-800">
                                    {editingEvent.attendeeMemberNames?.length
                                        ? editingEvent.attendeeMemberNames.join(', ')
                                        : editingEvent.attendeeMemberIds?.length
                                            ? editingEvent.attendeeMemberIds.join(', ')
                                            : '-'}
                                </div>
                            </div>
                            <div>
                                <div className="text-xs text-gray-500 mb-1">{t('project.meetingMinutes.form.contacts')}</div>
                                <div className="text-sm text-gray-800">
                                    {editingEvent.customerContactNames?.length
                                        ? editingEvent.customerContactNames.join(', ')
                                        : editingEvent.customerContactIds?.length
                                            ? editingEvent.customerContactIds.join(', ')
                                            : '-'}
                                </div>
                            </div>
                            <div>
                                <div className="text-xs text-gray-500 mb-1">{t('project.meetingMinutes.form.summary')}</div>
                                <div className="text-sm text-gray-700 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: editingEvent.summary || '-' }} />
                            </div>
                            {normalizeAudioFiles(editingEvent).length > 0 && (
                                <div className="space-y-2">
                                    <div className="text-xs text-gray-500">{t('project.meetingMinutes.form.recording')}</div>
                                    {normalizeAudioFiles(editingEvent).map((audio, index) => (
                                        <div key={`${audio.url}-${index}`} className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                                            <div className="text-xs text-gray-600 mb-2">
                                                {audio.name || `${t('common.audio')} ${index + 1}`}
                                                {audio.durationSec ? ` • ${formatDuration(audio.durationSec)}` : ''}
                                            </div>
                                            <audio controls className="w-full" src={resolveAudioPlaybackUrl(audio.url)} />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                </StandardDrawer>
            )}

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
            <EmailVerificationDialog
                isOpen={isDeleteVerificationOpen}
                title={t('dialog.confirmDelete.title')}
                message={t('project.schedule.confirmDelete')}
                userEmail={String((user as any)?.email || '')}
                onSendCode={handleSendDeleteCode}
                onConfirm={handleVerifyAndDelete}
                onCancel={() => setIsDeleteVerificationOpen(false)}
            />
        </>
    );
};

export default ProjectDrawerMeetingMinutes;
