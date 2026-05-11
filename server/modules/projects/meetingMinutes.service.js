import prisma from '../../utils/prisma.js';

const normalizeAudioFiles = (recordOrPayload = {}) => {
    const rawAudioFiles = recordOrPayload.audioFiles;
    if (Array.isArray(rawAudioFiles)) {
        return rawAudioFiles
            .map((item) => ({
                url: String(item?.url || '').trim(),
                name: String(item?.name || '').trim(),
                durationSec: item?.durationSec ?? null,
                sizeBytes: item?.sizeBytes ?? null,
                mimeType: String(item?.mimeType || '').trim()
            }))
            .filter((item) => item.url);
    }

    const audioUrlRaw = String(recordOrPayload.audio_url || recordOrPayload.audioUrl || '').trim();
    if (!audioUrlRaw) {
        return [];
    }

    try {
        const parsed = JSON.parse(audioUrlRaw);
        if (Array.isArray(parsed)) {
            return parsed
                .map((item) => ({
                    url: String(item?.url || '').trim(),
                    name: String(item?.name || '').trim(),
                    durationSec: item?.durationSec ?? null,
                    sizeBytes: item?.sizeBytes ?? null,
                    mimeType: String(item?.mimeType || '').trim()
                }))
                .filter((item) => item.url);
        }
    } catch {
        // Fallback to legacy single-audio fields.
    }

    return [{
        url: audioUrlRaw,
        name: String(recordOrPayload.audio_name || recordOrPayload.audioName || '').trim(),
        durationSec: recordOrPayload.audio_duration_sec ?? recordOrPayload.audioDurationSec ?? null,
        sizeBytes: recordOrPayload.audio_size_bytes != null
            ? Number(recordOrPayload.audio_size_bytes)
            : (recordOrPayload.audioSizeBytes ?? null),
        mimeType: String(recordOrPayload.audio_mime_type || recordOrPayload.audioMimeType || '').trim()
    }];
};

const serializeAudioFiles = (audioFiles) => {
    if (!Array.isArray(audioFiles) || audioFiles.length === 0) return null;
    return JSON.stringify(
        audioFiles.map((file) => ({
            url: String(file?.url || '').trim(),
            name: String(file?.name || '').trim(),
            durationSec: file?.durationSec ?? null,
            sizeBytes: file?.sizeBytes ?? null,
            mimeType: String(file?.mimeType || '').trim()
        })).filter((file) => file.url)
    );
};

const normalizeJsonArray = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

const normalizeIntIds = (value) =>
    normalizeJsonArray(value)
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0);

const attachResolvedNames = async (records, tenantId) => {
    const allMemberIds = [...new Set(records.flatMap((r) => normalizeIntIds(r.attendee_member_ids)))];
    const allContactIds = [...new Set(records.flatMap((r) => normalizeIntIds(r.customer_contact_ids)))];

    const [users, contacts] = await Promise.all([
        allMemberIds.length
            ? prisma.users.findMany({
                where: { id: { in: allMemberIds }, tenant_id: tenantId, },
                select: { id: true, name: true }
            })
            : Promise.resolve([]),
        allContactIds.length
            ? prisma.contacts.findMany({
                where: { id: { in: allContactIds }, tenant_id: tenantId, },
                select: { id: true, name: true }
            })
            : Promise.resolve([])
    ]);

    const userNameMap = new Map(users.map((u) => [u.id, u.name]));
    const contactNameMap = new Map(contacts.map((c) => [c.id, c.name || '']));

    return records.map((record) => {
        const attendeeMemberIds = normalizeJsonArray(record.attendee_member_ids);
        const customerContactIds = normalizeJsonArray(record.customer_contact_ids);
        const audioFiles = normalizeAudioFiles(record);
        const primaryAudio = audioFiles[0];
        return {
            id: record.id.toString(),
            projectId: record.project_id.toString(),
            subject: record.subject || '',
            meetingDate: record.meeting_date ? record.meeting_date.toISOString().split('T')[0] : '',
            attendeeMemberIds,
            attendeeMemberNames: attendeeMemberIds
                .map((id) => userNameMap.get(Number(id)))
                .filter(Boolean),
            customerContactIds,
            customerContactNames: customerContactIds
                .map((id) => contactNameMap.get(Number(id)))
                .filter(Boolean),
            summary: record.summary || '',
            todoItems: normalizeJsonArray(record.todo_items),
            audioFiles,
            audioUrl: primaryAudio?.url || '',
            audioName: primaryAudio?.name || '',
            audioDurationSec: primaryAudio?.durationSec ?? null,
            audioSizeBytes: primaryAudio?.sizeBytes ?? null,
            audioMimeType: primaryAudio?.mimeType || '',
            createdAt: record.created_at,
            updatedAt: record.updated_at
        };
    });
};

export const getMeetingMinutesByProject = async (projectId, tenantId) => {
    const records = await prisma.meeting_minutes.findMany({
        where: { project_id: parseInt(projectId, 10), tenant_id: tenantId, },
        orderBy: [{ meeting_date: 'desc' }, { created_at: 'desc' }]
    });
    return attachResolvedNames(records);
};

export const getMeetingMinutesById = async (id, tenantId) => {
    const record = await prisma.meeting_minutes.findUnique({
        where: { id: parseInt(id, 10), tenant_id: tenantId, }
    });
    if (!record) throw new Error('Meeting minutes not found');
    const [formatted] = await attachResolvedNames([record]);
    return formatted;
};

export const createMeetingMinutes = async (data, tenantId) => {
    const audioFiles = normalizeAudioFiles(data);
    const primaryAudio = audioFiles[0];
    const record = await prisma.meeting_minutes.create({
        data: {
            project_id: parseInt(data.projectId, 10),
            tenant_id: tenantId,
            subject: data.subject,
            meeting_date: new Date(data.meetingDate),
            attendee_member_ids: data.attendeeMemberIds || [],
            customer_contact_ids: data.customerContactIds || [],
            summary: data.summary || '',
            todo_items: data.todoItems || [],
            audio_url: serializeAudioFiles(audioFiles),
            audio_name: primaryAudio?.name || null,
            audio_duration_sec: primaryAudio?.durationSec ?? null,
            audio_size_bytes: primaryAudio?.sizeBytes ?? null,
            audio_mime_type: primaryAudio?.mimeType || null
        }
    });
    const [formatted] = await attachResolvedNames([record], tenantId);
    return formatted;
};

export const updateMeetingMinutes = async (id, data, tenantId) => {
    const updateData = {};
    if (data.subject !== undefined) updateData.subject = data.subject;
    if (data.meetingDate !== undefined) updateData.meeting_date = new Date(data.meetingDate);
    if (data.attendeeMemberIds !== undefined) updateData.attendee_member_ids = data.attendeeMemberIds || [];
    if (data.customerContactIds !== undefined) updateData.customer_contact_ids = data.customerContactIds || [];
    if (data.summary !== undefined) updateData.summary = data.summary || '';
    if (data.todoItems !== undefined) updateData.todo_items = data.todoItems || [];
    if (
        data.audioFiles !== undefined ||
        data.audioUrl !== undefined ||
        data.audioName !== undefined ||
        data.audioDurationSec !== undefined ||
        data.audioSizeBytes !== undefined ||
        data.audioMimeType !== undefined
    ) {
        const audioFiles = normalizeAudioFiles(data);
        const primaryAudio = audioFiles[0];
        updateData.audio_url = serializeAudioFiles(audioFiles);
        updateData.audio_name = primaryAudio?.name || null;
        updateData.audio_duration_sec = primaryAudio?.durationSec ?? null;
        updateData.audio_size_bytes = primaryAudio?.sizeBytes ?? null;
        updateData.audio_mime_type = primaryAudio?.mimeType || null;
    }

    const record = await prisma.meeting_minutes.update({
        where: { id: parseInt(id, 10), tenant_id: tenantId, },
        data: updateData
    });
    const [formatted] = await attachResolvedNames([record], tenantId);
    return formatted;
};

export const deleteMeetingMinutes = async (id, tenantId) => {
    await prisma.meeting_minutes.delete({
        where: { id: parseInt(id, 10), tenant_id: tenantId, }
    });
    return { success: true };
};
