import prisma from '../../utils/prisma.js';
import { hasActiveAiModel } from '../../utils/aiModelHelper.js';
import { getResumeParsingPrompt, RESUME_PARSING_SYSTEM_MESSAGE, getCandidateEvaluationPrompt, CANDIDATE_EVALUATION_SYSTEM_MESSAGE, parseAIResponse, AI_TEMPERATURES } from '../../utils/aiPrompts.js';
import { uploadToOSS } from '../../utils/ossClient.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';
import { extractPDFText } from '../../utils/pdfExtractor.js';
import imaps from 'imap-simple';
import { encryptApiKey as encrypt, decryptApiKey as decrypt } from '../../utils/apiKeyEncryption.js';
import { createNotification } from '../notifications/notification.service.js';
import { createCandidate } from './services/candidate.service.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';
import { llmGatewayService } from '../llm_gateway/llmGateway.service.js';
import iconv from 'iconv-lite';

const resolveDefaultTenantIdForBackgroundJobs = async () => {
    const fromEnv = String(process.env.DEFAULT_TENANT_ID || '').trim();
    if (fromEnv) return fromEnv;
    return null;
};

// Helper function to decode MIME-encoded filenames (RFC 2047)
function decodeMimeFilename(encoded) {
    if (!encoded) return '';

    // Match pattern: =?charset?encoding?encoded-text?=
    // RFC 2047
    const mimeRegex = /=\?([^?]+)\?([QB])\?([^?]+)\?=/gi;

    return encoded.replace(mimeRegex, (match, charset, encoding, text) => {
        try {
            let buffer;
            if (encoding.toUpperCase() === 'B') {
                // Base64 decoding
                buffer = Buffer.from(text, 'base64');
            } else if (encoding.toUpperCase() === 'Q') {
                // Quoted-printable decoding
                // Replace _ with space
                let binary = text.replace(/_/g, ' ');
                // Decode hex sequences to binary string
                binary = binary.replace(/=([0-9A-F]{2})/gi, (m, hex) =>
                    String.fromCharCode(parseInt(hex, 16))
                );
                // Convert binary string to buffer
                buffer = Buffer.from(binary, 'binary');
            }

            // Use iconv-lite to decode buffer using the specified charset
            let encodingName = charset.trim().toLowerCase();

            // Common aliases
            if (encodingName === 'ks_c_5601-1987') encodingName = 'cp949';

            // Check if iconv supports it
            if (iconv.encodingExists(encodingName)) {
                return iconv.decode(buffer, encodingName);
            } else {
                console.warn(`[MIME] Unsupported charset '${charset}', falling back to utf-8`);
                return buffer.toString('utf8');
            }
        } catch (e) {
            console.error('[MIME Decode Error]', e);
            return match;
        }
    });
}

// Helper function to notify Admin and HR users about new candidate imports
async function notifyAdminAndHRAboutNewCandidate(candidateName, importTime, tenantId) {
    try {
        const tid = requireTenantId(tenantId, 'recruitment.notifyAdminAndHRAboutNewCandidate');
        // Find role IDs for Admin and HR
        const targetRoles = await prisma.roles.findMany({
            where: { name: { in: ['Admin', 'HR'] }, tenant_id: tid },
            select: { id: true }
        });
        const targetRoleIds = targetRoles.map(r => r.id);

        let adminAndHRUsers = [];
        if (targetRoleIds.length > 0) {
            const allUsers = await prisma.users.findMany({
                where: { tenant_id: tid },
                select: { id: true, role_ids: true }
            });

            adminAndHRUsers = allUsers.filter(user => {
                if (!user.role_ids) return false;
                let ids = user.role_ids;
                try {
                    if (typeof ids === 'string') ids = JSON.parse(ids);
                } catch { return false; }

                if (!Array.isArray(ids)) return false;
                return ids.some(id => targetRoleIds.includes(parseInt(id)));
            }).map(u => ({ id: u.id }));
        }

        const formattedTime = new Date(importTime).toLocaleString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        // Create notification for each Admin/HR user
        const notificationPromises = adminAndHRUsers.map(user =>
            createNotification(
                user.id,
                'info',
                'New Candidate Imported',
                `Candidate "${candidateName}" was automatically imported from email at ${formattedTime}.`,
                '/recruitment',
                { candidate_name: candidateName, import_time: importTime }
            )
        );

        await Promise.all(notificationPromises);
        console.log(`[RecruitmentMonitor] Notified ${adminAndHRUsers.length} Admin/HR users about new candidate: ${candidateName}`);
    } catch (error) {
        console.error('[RecruitmentMonitor] Error sending notifications:', error);
        // Don't throw - notification failure shouldn't stop candidate creation
    }
}

// Legacy Jobs code removed

// --- CANDIDATES ---

// Legacy Candidates code removed

// --- RESUME PARSING ---



// Helper to normalize gender to Prisma enum
const normalizeGender = (val) => {
    if (!val) return undefined;
    const s = String(val).trim().toLowerCase();
    if (['male', 'man', 'm', '男'].includes(s)) return 'Male';
    if (['female', 'woman', 'f', '女'].includes(s)) return 'Female';
    if (['other'].includes(s)) return 'Other';
    if (['prefer not to say', 'secret'].includes(s)) return 'Prefer_not_to_say';
    // If it matches the enum exactly (case insensitive check done above implicitly for lowercase, but let's be safe for exact enum values)
    if (['Male', 'Female', 'Other', 'Prefer_not_to_say'].includes(val)) return val;
    return undefined;
};

export const parseResume = async (file, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.parseResume');
    if (!file) {
        throw new Error('No file uploaded');
    }

    if (file.mimetype !== 'application/pdf') {
        throw new Error('Only PDF files are supported');
    }

    await throwIfStorageQuotaExceeded(tid, file.buffer?.length || 0);

    // Extract text from PDF using universal extractor
    let text = '';
    try {
        text = await extractPDFText(file.buffer);
    } catch (pdfError) {
        console.error('PDF parsing error:', pdfError);
        throw new Error('Failed to extract text from PDF');
    }

    // Upload PDF to OSS
    let resumeUrl = null;
    let ossPath = null;
    try {
        const uploadResult = await uploadToOSS(
            file.buffer,
            file.originalname || 'resume.pdf',
            'resumes',
            tid
        );
        resumeUrl = uploadResult.url;
        ossPath = uploadResult.path;
    } catch (ossError) {
        console.error('OSS upload error:', ossError);
        // Continue without OSS URL if upload fails
    }

    // Require an active AI model before invoking the gateway.
    try {
        if (!await hasActiveAiModel(tid)) {
            // Fallback to basic parsing if no AI configured
            return basicParse(text, resumeUrl, ossPath);
        }
    } catch (aiError) {
        console.error('Failed to get AI config:', aiError);
        return basicParse(text, resumeUrl, ossPath);
    }


    // Use AI to parse resume
    try {
        const completion = await llmGatewayService.invoke({
            messages: [
                {
                    role: 'system',
                    content: RESUME_PARSING_SYSTEM_MESSAGE
                },
                {
                    role: 'user',
                    content: getResumeParsingPrompt(text)
                }
            ],
            temperature: AI_TEMPERATURES.RESUME_PARSING,
            metadata: {
                tenantId: tid,
                userId: 'system',
                operation: 'recruitment_resume_parse',
                moduleKey: 'recruitment_resume',
            },
        });

        console.log(
            `[Resume Parser] Routed via LLM Gateway using ${completion?.metadata?.provider || 'unknown'} `
            + `(${completion?.metadata?.model || 'unknown'})`
        );

        const responseContent = completion?.content || '';

        // Extract JSON from response using centralized parser
        const parsedData = parseAIResponse(responseContent);

        return {
            text: text,
            email: parsedData.email,
            phone: parsedData.phone,
            name: parsedData.name,
            age: parsedData.age,
            gender: normalizeGender(parsedData.gender),
            stability: parsedData.stability,
            skills: Array.isArray(parsedData.skills) ? parsedData.skills.join(', ') : (parsedData.skills || ''),
            notes: parsedData.summary || '',
            education_history: parsedData.educationHistory || [],
            work_experience: parsedData.workExperience || [],
            project_experience: parsedData.projectExperience || [],
            certificates: parsedData.certificates || [],
            parsed_data: parsedData,
            resume_url: resumeUrl,
            oss_path: ossPath,
            preview: text.substring(0, 500) + '...'
        };
    } catch (aiError) {
        console.error('AI parsing error:', aiError);
        // Fallback to basic parsing
        return basicParse(text, resumeUrl, ossPath);
    }
};

// Basic fallback parsing without AI
function basicParse(text, resumeUrl = null, ossPath = null) {
    const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)/gi;
    const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;

    const emails = text.match(emailRegex);
    const phones = text.match(phoneRegex);

    // Try to extract name (Chinese or English)
    let name = null;

    // Method 1: Look for Chinese name pattern (2-4 Chinese characters)
    // After labels like "姓名:", "名字:", "Name:" or at the start
    const chineseNameMatch = text.match(/(?:姓名|名字|Name|NAME)[\s:：]+?([\u4e00-\u9fa5]{2,4})/);
    if (chineseNameMatch) {
        name = chineseNameMatch[1];
    }

    // Method 2: Look for English name pattern
    if (!name) {
        const englishNameMatch = text.match(/(?:Name|NAME)[\s:]+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)/);
        if (englishNameMatch) {
            name = englishNameMatch[1];
        }
    }

    // Method 3: Try first line for Chinese name (2-4 Chinese characters)
    if (!name) {
        const firstLine = text.split('\n')[0].trim();
        const chineseOnly = firstLine.match(/^([\u4e00-\u9fa5]{2,4})$/);
        if (chineseOnly) {
            name = chineseOnly[1];
        }
    }

    // Method 4: Try first line for English name
    if (!name) {
        const firstLine = text.split('\n')[0].trim();
        if (firstLine.length > 0 && firstLine.length < 50 && /^[A-Z]/.test(firstLine)) {
            name = firstLine;
        }
    }

    return {
        text: text,
        email: emails ? emails[0] : null,
        phone: phones ? phones[0] : null,
        name: name,
        skills: '',
        parsed_data: {
            name: name,
            email: emails ? emails[0] : null,
            phone: phones ? phones[0] : null,
            summary: null,
            skills: [],
            experience: [],
            education: []
        },
        resume_url: resumeUrl,
        oss_path: ossPath,
        preview: text.substring(0, 500) + '...'
    };
}

// --- CANDIDATE EVALUATION ---

export const evaluateCandidate = async (candidateId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.evaluateCandidate');
    // Fetch candidate data
    const candidate = await prisma.candidates.findFirst({
        where: {
            id: parseInt(candidateId),
            tenant_id: tid,
        },
        include: {
            job_postings: true
        }
    });

    if (!candidate) {
        throw new Error('Candidate not found');
    }

    // Check if candidate has parsed resume data
    if (!candidate.parsed_data || Object.keys(candidate.parsed_data).length === 0) {
        throw new Error('Candidate has no parsed resume data. Please upload and parse a resume first.');
    }

    // Check if candidate has an associated job
    if (!candidate.job_id || !candidate.job_postings) {
        throw new Error('Candidate has no associated job position. Please assign a job position first.');
    }

    const jobData = candidate.job_postings;

    // Prepare candidate data for evaluation
    const candidateData = {
        name: candidate.name,
        email: candidate.email,
        phone: candidate.phone,
        age: candidate.age,
        gender: candidate.gender,
        stability: candidate.stability,
        skills: candidate.skills,
        workExperience: candidate.work_experience,
        educationHistory: candidate.education_history,
        projectExperience: candidate.project_experience,
        certificates: candidate.certificates,
        parsedData: candidate.parsed_data
    };

    // Get active AI model
    if (!await hasActiveAiModel(tid)) {
        throw new Error('No active AI model configured. Please configure an AI model in settings.');
    }

    // Use AI to evaluate candidate
    try {
        const completion = await llmGatewayService.invoke({
            messages: [
                {
                    role: 'system',
                    content: CANDIDATE_EVALUATION_SYSTEM_MESSAGE
                },
                {
                    role: 'user',
                    content: getCandidateEvaluationPrompt(candidateData, jobData)
                }
            ],
            temperature: AI_TEMPERATURES.CANDIDATE_EVALUATION,
            metadata: {
                tenantId: tid,
                userId: 'system',
                operation: 'recruitment_candidate_evaluation',
                moduleKey: 'recruitment_evaluate',
            },
        });

        console.log(
            `[Candidate Evaluator] Routed via LLM Gateway using ${completion?.metadata?.provider || 'unknown'} `
            + `(${completion?.metadata?.model || 'unknown'})`
        );

        const responseContent = completion?.content || '';

        // Extract JSON from response
        const evaluation = parseAIResponse(responseContent);

        // Save evaluation to database
        const savedEvaluation = await prisma.candidate_evaluations.create({
            data: withTenantId({
                candidate_id: candidate.id,
                job_id: jobData.id,
                overall_score: evaluation.overallScore || 0,
                recommendation: evaluation.recommendation || 'Not Recommended',
                strengths: evaluation.strengths || [],
                weaknesses: evaluation.weaknesses || [],
                skills_match: evaluation.skillsMatch || 0,
                experience_match: evaluation.experienceMatch || 0,
                education_match: evaluation.educationMatch || 0,
                summary: evaluation.summary || '',
                evaluation_data: evaluation,
                candidate_snapshot: candidateData,
                job_snapshot: {
                    id: jobData.id,
                    title: jobData.title,
                    department: jobData.department,
                    location: jobData.location,
                    type: jobData.type,
                    description: jobData.description,
                    requirements: jobData.requirements,
                    salary_range: jobData.salary_range
                },
                evaluated_at: new Date()
            }, tid),
        });

        console.log(`[Candidate Evaluator] Saved evaluation ID: ${savedEvaluation.id} for candidate ${candidate.id}`);

        return {
            candidateId: candidate.id,
            candidateName: candidate.name,
            jobId: jobData.id,
            jobTitle: jobData.title,
            evaluation: evaluation,
            evaluatedAt: new Date().toISOString(),
            evaluationId: savedEvaluation.id
        };
    } catch (aiError) {
        console.error('AI evaluation error:', aiError);
        throw new Error(`Failed to evaluate candidate: ${aiError.message}`);
    }
};

// --- SETTINGS ---

export const getSettings = async (tenantId = null) => {
    const resolvedTenantId = requireTenantId(tenantId, 'recruitment.service.getSettings');
    let settings = await prisma.recruitment_settings.findFirst({
        where: { tenant_id: resolvedTenantId },
        orderBy: { id: 'desc' }
    });
    if (!settings) return {};

    return {
        ...settings,
        imap_password: settings.imap_password ? await decrypt(settings.imap_password) : ''
    };
};

export const updateSettings = async (data, tenantId = null) => {
    const safeTenantId = requireTenantId(tenantId, 'recruitment.service.updateSettings');
    const { imap_host, imap_port, imap_user, imap_password, is_active, max_emails_per_cycle, folder_config, mail_monitor_enabled } = data;

    let encryptedPassword = undefined;
    if (imap_password && imap_password.trim() !== '') {
        encryptedPassword = await encrypt(imap_password);
    }

    const updateData = {
        imap_host,
        imap_port: imap_port ? parseInt(imap_port) : undefined,
        imap_user,
        is_active,
        mail_monitor_enabled: mail_monitor_enabled !== undefined ? mail_monitor_enabled : false,
        max_emails_per_cycle: max_emails_per_cycle ? parseInt(max_emails_per_cycle) : 20,
        folder_config: folder_config || []
    };
    if (encryptedPassword) {
        updateData.imap_password = encryptedPassword;
    }

    let settings;
    // Try to find first
    const existing = await prisma.recruitment_settings.findFirst({
        where: { tenant_id: safeTenantId },
        orderBy: { id: 'desc' }
    });

    if (existing) {
        settings = await prisma.recruitment_settings.update({
            where: { id: existing.id },
            data: updateData
        });
    } else {
        // Create
        settings = await prisma.recruitment_settings.create({
            data: {
                ...updateData,
                tenant_id: safeTenantId
            }
        });
    }

    return {
        ...settings,
        imap_password: settings.imap_password ? await decrypt(settings.imap_password) : ''
    };
};

export const testConnection = async (data) => {
    const { imap_host, imap_port, imap_user, imap_password } = data;

    const config = {
        imap: {
            user: imap_user,
            password: imap_password,
            host: imap_host,
            port: imap_port ? parseInt(imap_port) : 993,
            tls: true,
            authTimeout: 10000
        }
    };

    try {
        const connection = await imaps.connect(config);
        await connection.end();
        return { success: true, message: 'Connection successful' };
    } catch (error) {
        console.error("IMAP Connection Error:", error);
        throw new Error(error.message || 'Connection failed');
    }
};

// --- MAIL MONITOR ---
let monitorInterval = null;

export const monitorMail = async () => {
    try {
        const tenantId = await resolveDefaultTenantIdForBackgroundJobs();
        if (!tenantId) return;
        const settings = await getSettings(tenantId);
        if (!settings || !settings.imap_host || !settings.imap_user || !settings.imap_password) {
            return;
        }

        // Check active status
        if (!settings.is_active) {
            return;
        }

        console.log('[RecruitmentMonitor] Starting mail scan...');

        const config = {
            imap: {
                user: settings.imap_user,
                password: settings.imap_password,
                host: settings.imap_host,
                port: settings.imap_port || 993,
                tls: true,
                authTimeout: 10000
            }
        };

        const connection = await imaps.connect(config);

        // Loop through configured folders
        const folderConfigs = settings.folder_config || [];

        for (const fc of folderConfigs) {
            if (!fc.folder) continue;

            try {
                console.log(`[RecruitmentMonitor] Opening folder: ${fc.folder}`);
                const box = await connection.openBox(fc.folder);
                console.log(`[RecruitmentMonitor] Folder opened successfully. Total messages: ${box.messages.total}, Unseen: ${box.messages.unseen || 'unknown'}`);

                // Search UNSEEN - Optimized to fetch UIDs first
                const uids = await new Promise((resolve, reject) => {
                    connection.imap.search(['UNSEEN'], (err, results) => {
                        if (err) reject(err);
                        else resolve(results || []);
                    });
                });

                console.log(`[RecruitmentMonitor] Found ${uids.length} unread UIDs in ${fc.folder}`);
                if (uids.length === 0) continue;

                // Process max N latest unread emails (configurable via settings)
                const maxEmails = settings.max_emails_per_cycle || 20;
                const uidsToFetch = uids.slice(-maxEmails);
                console.log(`[RecruitmentMonitor] Processing ${uidsToFetch.length} most recent emails (max: ${maxEmails}, UIDs: ${uidsToFetch.join(',')})`);

                // Fetch messages using node-imap's fetch directly for proper UID handling
                const messages = await new Promise((resolve, reject) => {
                    const fetchedMessages = [];
                    const fetch = connection.imap.fetch(uidsToFetch, {
                        bodies: ['HEADER', 'TEXT', ''],
                        struct: true,
                        markSeen: false
                    });

                    fetch.on('message', (msg, _seqno) => {
                        const messageData = { attributes: {}, parts: [] };

                        msg.on('body', (stream, info) => {
                            let buffer = '';
                            stream.on('data', (chunk) => {
                                buffer += chunk.toString('utf8');
                            });
                            stream.once('end', () => {
                                messageData.parts.push({ which: info.which, size: info.size, body: buffer });
                            });
                        });

                        msg.once('attributes', (attrs) => {
                            messageData.attributes = attrs;
                        });

                        msg.once('end', () => {
                            fetchedMessages.push(messageData);
                        });
                    });

                    fetch.once('error', reject);
                    fetch.once('end', () => {
                        resolve(fetchedMessages);
                    });
                });

                console.log(`[RecruitmentMonitor] Fetched ${messages.length} messages from ${fc.folder}`);

                for (const message of messages) {
                    try {
                        console.log('[RecruitmentMonitor] Message attributes:', JSON.stringify({
                            uid: message.attributes.uid,
                            hasStruct: !!message.attributes.struct,
                            structType: typeof message.attributes.struct
                        }));

                        if (!message.attributes.struct) {
                            console.log('[RecruitmentMonitor] WARNING: Message has no struct, skipping');
                            continue;
                        }

                        const parts = imaps.getParts(message.attributes.struct);
                        console.log(`[RecruitmentMonitor] Found ${parts.length} parts in message`);

                        parts.forEach((part, idx) => {
                            console.log(`[RecruitmentMonitor] Part ${idx}:`, JSON.stringify({
                                partID: part.partID,
                                type: part.type,
                                subtype: part.subtype,
                                disposition: part.disposition,
                                params: part.params
                            }));
                        });

                        const attachments = parts.filter(part =>
                            part.disposition &&
                            part.disposition.type.toUpperCase() === 'ATTACHMENT'
                        );

                        console.log(`[RecruitmentMonitor] Found ${attachments.length} attachments`);
                        let processed = false;

                        for (const attachment of attachments) {
                            // Check for PDF - either by subtype or filename extension
                            // Many email clients send PDFs as application/octet-stream
                            const subtype = attachment.subtype.toUpperCase();
                            const encodedFilename = attachment.disposition?.params?.filename || attachment.params?.name || '';
                            const filename = decodeMimeFilename(encodedFilename);
                            const isPDF = subtype === 'PDF' || filename.toLowerCase().endsWith('.pdf');

                            console.log(`[RecruitmentMonitor] Checking attachment - subtype: ${subtype}, encoded: ${encodedFilename.substring(0, 50)}..., decoded: ${filename}, isPDF: ${isPDF}`);

                            if (isPDF) {
                                console.log('[RecruitmentMonitor] Processing PDF attachment:', filename);

                                const partData = await connection.getPartData(message, attachment);

                                // Ensure filename ends with .pdf
                                let sanitizedFilename = filename || 'resume.pdf';
                                if (!sanitizedFilename.toLowerCase().endsWith('.pdf')) {
                                    sanitizedFilename += '.pdf';
                                }

                                const file = {
                                    buffer: partData,
                                    mimetype: 'application/pdf',
                                    originalname: sanitizedFilename
                                };

                                // Parse
                                // Note: parseResume is an Update, createCandidate is a Create.
                                // We use parseResume to get data first.
                                const parsed = await parseResume(file, tenantId);



                                // Create Candidate
                                const importTime = new Date();
                                const candidateData = {
                                    ...parsed,
                                    // Ensure name is never null (use filename as fallback)
                                    name: parsed.name || sanitizedFilename.replace(/\.pdf$/i, '') || 'Unknown Candidate',
                                    // Ensure email is never null (required field)
                                    email: parsed.email || `noemail_${Date.now()}@placeholder.local`,
                                    status: 'New',
                                    resume_url: parsed.resume_url
                                };

                                // Only add job_id if it exists
                                if (fc.jobId) {
                                    candidateData.job_id = fc.jobId;
                                }

                                const _newCandidate = await createCandidate(candidateData, { id: 'system', name: 'MailMonitor' }, tenantId);

                                // Notify Admin and HR users
                                await notifyAdminAndHRAboutNewCandidate(parsed.name || 'Unknown Candidate', importTime, tenantId);

                                processed = true;
                                console.log(`[RecruitmentMonitor] Created candidate for ${parsed.email || 'unknown'}`);
                            }
                        }

                        if (processed) {
                            // Mark as seen
                            await connection.addFlags(message.attributes.uid, '\\Seen');
                        }

                    } catch (msgErr) {
                        console.error('[RecruitmentMonitor] Error processing message:', msgErr);
                    }
                }

            } catch (folderErr) {
                console.error(`[RecruitmentMonitor] Error in folder ${fc.folder}:`, folderErr);
            }
        }

        await connection.end();
        console.log('[RecruitmentMonitor] Scan complete.');

    } catch (err) {
        console.error('[RecruitmentMonitor] Scan failed:', err.message);
    }
};

export const startRecruitmentMailMonitor = () => {
    if (monitorInterval) {
        console.log('[RecruitmentMonitor] Monitor already running.');
        return;
    }

    // Run immediately on start (with slight delay to ensure DB ready)
    setTimeout(monitorMail, 5000);

    // Interval 5 minutes
    monitorInterval = setInterval(monitorMail, 5 * 60 * 1000);
    console.log('[RecruitmentMonitor] Started (Interval: 5m)');
};

// Legacy Interview Management code removed

export const stopRecruitmentMailMonitor = () => {
    if (monitorInterval) {
        clearInterval(monitorInterval);
        monitorInterval = null;
        console.log('[RecruitmentMonitor] Stopped.');
    }
};
