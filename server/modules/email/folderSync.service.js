import imaps from 'imap-simple';
import { decryptApiKey } from '../../utils/apiKeyEncryption.js';
import pool from '../../db.js';
import { decodeEmailContent } from './emailDecoder.js';
import { getUserFolders } from './email.service.js';

// Multi-folder email synchronization functions

const getTenantIdForUser = async (userId) => {
    const [rows] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!rows?.length) {
        throw new Error('User not found');
    }
    return rows[0]?.tenant_id || null;
};

/**
 * Get or create folder sync state
 */
async function getFolderSyncState(userId, tenantId, folderPath) {
    const [rows] = await pool.query(
        'SELECT * FROM email_folder_sync_state WHERE tenant_id <=> ? AND user_id = ? AND folder_path = ?',
        [tenantId, userId, folderPath]
    );

    if (rows.length > 0) {
        return rows[0];
    }

    // Create new sync state
    await pool.query(
        'INSERT INTO email_folder_sync_state (tenant_id, user_id, folder_path, last_synced_uid, email_count) VALUES (?, ?, ?, 0, 0)',
        [tenantId, userId, folderPath]
    );

    return {
        user_id: userId,
        folder_path: folderPath,
        last_synced_uid: 0,
        email_count: 0,
        last_sync_time: new Date()
    };
}

/**
 * Update folder sync state
 */
async function updateFolderSyncState(userId, tenantId, folderPath, maxUid, emailCount) {
    await pool.query(
        `UPDATE email_folder_sync_state 
         SET last_synced_uid = ?, email_count = email_count + ?, last_sync_time = NOW() 
         WHERE tenant_id <=> ? AND user_id = ? AND folder_path = ?`,
        [maxUid, emailCount, tenantId, userId, folderPath]
    );
}

/**
 * Get IMAP configuration for a user
 */
async function getImapConfig(userId) {
    const tenantId = await getTenantIdForUser(userId);
    const [configRows] = await pool.query(
        'SELECT * FROM user_email_configs WHERE tenant_id <=> ? AND user_id = ?',
        [tenantId, userId]
    );

    if (configRows.length === 0) {
        throw new Error('Email configuration not found');
    }

    const config = configRows.find((row) => Number(row?.is_default || 0) === 1) || configRows[0];
    const imapUser = String(config.imap_user || config.email_address || '').trim();
    if (!config.imap_host || !imapUser) {
        throw new Error('Active profile is missing IMAP host or mailbox');
    }
    const imapPassword = config.imap_password ? await decryptApiKey(config.imap_password, tenantId) : null;

    if (!imapPassword) {
        throw new Error('IMAP password not configured');
    }

    return {
        tenantId,
        imap: {
            user: imapUser,
            password: imapPassword,
            host: config.imap_host,
            port: parseInt(config.imap_port),
            tls: !!config.imap_tls,
            authTimeout: 30000,
            connTimeout: 30000,
            tlsOptions: { rejectUnauthorized: false }
        }
    };
}

const EMAIL_CATEGORY_KEYS = ['primary', 'social', 'promotions', 'updates', 'forums', 'other'];

const normalizeProviderLabels = (rawLabels, folderPath) => {
    const labels = Array.isArray(rawLabels)
        ? rawLabels.map((item) => String(item || '').trim()).filter(Boolean)
        : [];
    if (labels.length > 0) {
        return Array.from(new Set(labels));
    }
    const normalizedFolder = String(folderPath || '').trim();
    return normalizedFolder ? [normalizedFolder] : ['INBOX'];
};

const normalizeLabelDisplayName = (providerLabelId) => {
    return String(providerLabelId || '')
        .replace(/^\\/, '')
        .replace(/^CATEGORY_/, 'Category ')
        .replace(/_/g, ' ')
        .trim() || 'Label';
};

const isSystemLabel = (providerLabelId) => {
    const label = String(providerLabelId || '');
    const upper = label.toUpperCase();
    return label.startsWith('\\')
        || upper.startsWith('CATEGORY_')
        || upper === 'INBOX'
        || upper === 'SENT'
        || upper === 'DRAFTS'
        || upper === 'TRASH'
        || upper === 'SPAM'
        || upper === 'ARCHIVE';
};

const deriveCategoryKey = (providerLabels, folderPath) => {
    const labelsUpper = providerLabels.map((label) => String(label || '').toUpperCase());
    if (labelsUpper.some((label) => label.includes('CATEGORY_SOCIAL'))) return 'social';
    if (labelsUpper.some((label) => label.includes('CATEGORY_PROMOTIONS'))) return 'promotions';
    if (labelsUpper.some((label) => label.includes('CATEGORY_UPDATES'))) return 'updates';
    if (labelsUpper.some((label) => label.includes('CATEGORY_FORUMS'))) return 'forums';
    if (labelsUpper.some((label) => label.includes('CATEGORY_PRIMARY'))) return 'primary';

    const folder = String(folderPath || '').toLowerCase();
    if (folder.includes('social')) return 'social';
    if (folder.includes('promotion')) return 'promotions';
    if (folder.includes('update')) return 'updates';
    if (folder.includes('forum')) return 'forums';
    return 'primary';
};

const toSnippet = (content) => {
    const plain = String(content || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return plain.slice(0, 280);
};

const getProviderThreadId = (attributes, messageId, uid) => {
    const rawThreadId = attributes?.['x-gm-thrid'] ?? attributes?.['X-GM-THRID'] ?? attributes?.x_gm_thrid;
    if (rawThreadId) return String(rawThreadId);
    if (messageId) return String(messageId);
    return `uid-${String(uid || '0')}`;
};

const upsertEmailThread = async (userId, tenantId, providerThreadId, payload) => {
    if (!providerThreadId) return null;
    await pool.query(
        `INSERT INTO email_threads
         (tenant_id, user_id, provider_thread_id, subject, snippet, last_email_date, unread_count, message_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE
         subject = VALUES(subject),
         snippet = VALUES(snippet),
         last_email_date = VALUES(last_email_date),
         unread_count = LEAST(unread_count, VALUES(unread_count)),
         updated_at = NOW()`,
        [
            tenantId,
            userId,
            providerThreadId,
            payload.subject || null,
            payload.snippet || null,
            payload.emailDate || null,
            payload.isRead ? 0 : 1
        ]
    );
    const [[threadRow]] = await pool.query(
        `SELECT id FROM email_threads
         WHERE tenant_id <=> ? AND user_id = ? AND provider_thread_id = ?
         LIMIT 1`,
        [tenantId, userId, providerThreadId]
    );
    return threadRow?.id || null;
};

const upsertProviderLabel = async (userId, tenantId, providerLabelId, categoryKey) => {
    await pool.query(
        `INSERT INTO email_provider_labels
         (tenant_id, user_id, provider_label_id, display_name, label_type, category_key, is_visible)
         VALUES (?, ?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE
         display_name = VALUES(display_name),
         category_key = COALESCE(VALUES(category_key), category_key),
         updated_at = NOW()`,
        [
            tenantId,
            userId,
            providerLabelId,
            normalizeLabelDisplayName(providerLabelId),
            isSystemLabel(providerLabelId) ? 'system' : 'user',
            EMAIL_CATEGORY_KEYS.includes(categoryKey) ? categoryKey : null
        ]
    );

    const [[labelRow]] = await pool.query(
        `SELECT id FROM email_provider_labels
         WHERE tenant_id <=> ? AND user_id = ? AND provider_label_id = ?
         LIMIT 1`,
        [tenantId, userId, providerLabelId]
    );
    return labelRow?.id || null;
};

const syncEmailLabelMappings = async (emailId, tenantId, labelIds) => {
    await pool.query('DELETE FROM email_message_labels WHERE tenant_id <=> ? AND email_id = ?', [tenantId, emailId]);
    if (!Array.isArray(labelIds) || labelIds.length === 0) return;
    const values = labelIds.map((labelId) => [tenantId, emailId, labelId]);
    await pool.query(
        `INSERT INTO email_message_labels (tenant_id, email_id, label_id) VALUES ?`,
        [values]
    );
};

/**
 * Sync emails from a specific folder
 * @param {string} userId - User ID
 * @param {string} folderPath - IMAP folder path
 * @param {number} limit - Maximum number of emails to fetch
 * @returns {Promise<Array>} Array of synced emails
 */
export const syncFolderEmails = async (userId, folderPath, limit = 50) => {
    console.log(`[Email Folder Sync] Starting sync for user ${userId}, folder: ${folderPath}`);

    let connection;
    try {
        // Get IMAP config
        const imapConfig = await getImapConfig(userId);
        const tenantId = imapConfig.tenantId;

        // Connect to IMAP
        connection = await imaps.connect(imapConfig);

        // Open the specified folder
        await connection.openBox(folderPath);

        // Get sync state
        const syncState = await getFolderSyncState(userId, tenantId, folderPath);

        // Build search criteria for incremental sync
        let searchCriteria;
        if (syncState.last_synced_uid > 0) {
            // Only fetch emails with UID greater than last synced
            searchCriteria = [['UID', `${syncState.last_synced_uid + 1}:*`]];
        } else {
            // First sync - get all emails
            searchCriteria = ['ALL'];
        }

        const imapHost = String(imapConfig?.imap?.host || '').toLowerCase();
        const supportsGmailExtensions = imapHost.includes('gmail');
        const fetchOptions = {
            bodies: ['HEADER', 'TEXT', ''],
            struct: true,
            markSeen: false
        };
        if (supportsGmailExtensions) {
            fetchOptions.extensions = ['X-GM-THRID', 'X-GM-LABELS', 'X-GM-MSGID'];
        }

        // Fetch messages
        const messages = await connection.search(searchCriteria, fetchOptions);

        if (messages.length === 0) {
            console.log(`[Email Folder Sync] No new emails in ${folderPath}`);
            await connection.end();
            return [];
        }

        console.log(`[Email Folder Sync] Found ${messages.length} new emails in ${folderPath}`);

        // Sort by date and limit
        const sortedMessages = messages
            .sort((a, b) => {
                const dateA = new Date(a.parts?.find(p => p.which === 'HEADER')?.body?.date?.[0] || 0);
                const dateB = new Date(b.parts?.find(p => p.which === 'HEADER')?.body?.date?.[0] || 0);
                return dateB - dateA;
            })
            .slice(0, limit);

        // Process and store emails
        const emails = [];
        let maxUid = syncState.last_synced_uid;

        for (const message of sortedMessages) {
            try {
                const uid = message.attributes.uid;
                if (uid > maxUid) {
                    maxUid = uid;
                }

                const header = message.parts?.find(part => part.which === 'HEADER')?.body || {};

                // Extract email body - prefer HTML, fallback to plain text
                let htmlBody = '';
                let textBody = '';

                // Get all parts
                const allParts = message.parts || [];

                // Track MIME parts for charset detection
                let htmlMimePart = '';
                let textMimePart = '';

                // Find HTML and text parts - use proper IMAP structure
                for (const part of allParts) {
                    if (part.which === 'TEXT') {
                        textBody = part.body || '';
                    } else if (part.which === '') {
                        // This is the full raw body
                        const fullBody = part.body || '';

                        if (typeof fullBody === 'string' && fullBody.length > 0) {
                            // Try multiple strategies to extract HTML

                            // Strategy 1: Look for complete HTML document
                            let htmlMatch = fullBody.match(/<!DOCTYPE html[\s\S]*?<\/html>/i);
                            if (!htmlMatch) {
                                htmlMatch = fullBody.match(/<html[\s\S]*?<\/html>/i);
                            }
                            if (htmlMatch) {
                                htmlBody = htmlMatch[0];
                                htmlMimePart = fullBody; // Save full body as MIME part for charset detection
                            }

                            // Strategy 2: If no complete HTML, try MIME multipart parsing
                            if (!htmlBody) {
                                // Find the HTML part in multipart message
                                // Look for Content-Type: text/html and extract everything until next boundary
                                const parts = fullBody.split(/--[^\r\n]+/);
                                for (const mimePart of parts) {
                                    if (/Content-Type:\s*text\/html/i.test(mimePart)) {
                                        // Extract content after headers (double newline)
                                        const contentMatch = mimePart.match(/\r?\n\r?\n([\s\S]+)/);
                                        if (contentMatch) {
                                            htmlBody = contentMatch[1].trim();
                                            htmlMimePart = mimePart; // Save MIME part for charset detection
                                            break;
                                        }
                                    }
                                    // Also try to get plain text if not found yet
                                    if (!textBody && /Content-Type:\s*text\/plain/i.test(mimePart)) {
                                        const contentMatch = mimePart.match(/\r?\n\r?\n([\s\S]+)/);
                                        if (contentMatch) {
                                            textBody = contentMatch[1].trim();
                                            textMimePart = mimePart; // Save MIME part for charset detection
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Get the full MIME part for context (fallback)
                const fullBodyPart = allParts.find(p => p.which === '')?.body || '';

                const decodedHtml = decodeEmailContent(htmlBody, htmlMimePart || fullBodyPart);
                const decodedText = decodeEmailContent(textBody, textMimePart || fullBodyPart);
                const finalBody = decodedHtml || decodedText || 'No content';

                // Prepare email data
                const emailData = {
                    uid: uid,
                    messageId: header['message-id']?.[0] || '',
                    from: header.from?.[0] || '',
                    to: header.to?.[0] || '',
                    subject: header.subject?.[0] || '(No Subject)',
                    body: finalBody,
                    snippet: toSnippet(finalBody),
                    date: header.date?.[0] || new Date().toISOString(),
                    isRead: message.attributes.flags?.includes('\\Seen') || false,
                    hasAttachments: message.attributes.struct?.some(part => part.disposition?.type === 'attachment') || false,
                    flags: message.attributes.flags || []
                };

                const rawProviderLabels = message.attributes?.['x-gm-labels'] ?? message.attributes?.['X-GM-LABELS'] ?? [];
                const hasProviderMetadata = (Array.isArray(rawProviderLabels) && rawProviderLabels.length > 0)
                    || Boolean(message.attributes?.['x-gm-thrid'] ?? message.attributes?.['X-GM-THRID']);
                const providerLabels = hasProviderMetadata ? normalizeProviderLabels(rawProviderLabels, folderPath) : [];
                const categoryKey = deriveCategoryKey(providerLabels, folderPath);
                const providerThreadId = hasProviderMetadata ? getProviderThreadId(message.attributes, emailData.messageId, emailData.uid) : null;
                const threadId = hasProviderMetadata
                    ? await upsertEmailThread(userId, tenantId, providerThreadId, {
                        subject: emailData.subject,
                        snippet: emailData.snippet,
                        emailDate: new Date(emailData.date),
                        isRead: emailData.isRead
                    })
                    : null;

                // Store in database with folder_path
                try {
                    await pool.query(
                        `INSERT INTO emails 
                        (tenant_id, user_id, uid, message_id, from_address, to_address, subject, body, email_date, is_read, has_attachments, flags, folder_path, snippet, provider_thread_id, category_key, thread_id)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON DUPLICATE KEY UPDATE 
                        is_read = VALUES(is_read), 
                        flags = VALUES(flags),
                        snippet = VALUES(snippet),
                        provider_thread_id = VALUES(provider_thread_id),
                        category_key = VALUES(category_key),
                        thread_id = VALUES(thread_id),
                        updated_at = NOW()`,
                        [
                            tenantId,
                            userId,
                            emailData.uid,
                            emailData.messageId,
                            emailData.from,
                            emailData.to,
                            emailData.subject,
                            emailData.body,
                            new Date(emailData.date),
                            emailData.isRead ? 1 : 0,
                            emailData.hasAttachments ? 1 : 0,
                            JSON.stringify(emailData.flags),
                            folderPath,
                            emailData.snippet,
                            providerThreadId,
                            categoryKey,
                            threadId
                        ]
                    );

                    if (emailData.uid && hasProviderMetadata) {
                        const emailIdQueryResult = await pool.query(
                            `SELECT id FROM emails WHERE tenant_id <=> ? AND user_id = ? AND uid = ? AND folder_path = ? LIMIT 1`,
                            [tenantId, userId, emailData.uid, folderPath]
                        );
                        const emailRow = Array.isArray(emailIdQueryResult?.[0]) ? emailIdQueryResult[0][0] : null;
                        if (!emailRow?.id) {
                            emails.push(emailData);
                            continue;
                        }
                        const labelIds = [];
                        for (const providerLabelId of providerLabels) {
                            const labelId = await upsertProviderLabel(userId, tenantId, providerLabelId, categoryKey);
                            if (labelId) labelIds.push(labelId);
                        }
                        await syncEmailLabelMappings(emailRow.id, tenantId, Array.from(new Set(labelIds)));
                    }

                    emails.push(emailData);
                } catch (dbError) {
                    console.error(`[Email Folder Sync] Error storing email:`, dbError.message);
                }
            } catch (emailError) {
                console.error(`[Email Folder Sync] Error processing email:`, emailError.message);
            }
        }

        // Update sync state
        if (maxUid > syncState.last_synced_uid) {
            await updateFolderSyncState(userId, tenantId, folderPath, maxUid, emails.length);
        }

        await connection.end();

        console.log(`[Email Folder Sync] Successfully synced ${emails.length} emails from ${folderPath}`);
        return emails;

    } catch (error) {
        if (connection) {
            try {
                await connection.end();
            } catch {
                // Ignore cleanup errors
            }
        }
        console.error(`[Email Folder Sync] Error syncing folder ${folderPath}:`, error.message);
        throw error;
    }
};

/**
 * Sync all folders for a user
 * @param {string} userId - User ID
 * @returns {Promise<Array>} Array of sync results per folder
 */
export const syncAllFolders = async (userId) => {
    console.log(`[Email Folder Sync] Starting sync for all folders, user: ${userId}`);

    try {
        const folders = await getUserFolders(userId);
        const results = [];

        for (const folder of folders) {
            try {
                const emails = await syncFolderEmails(userId, folder.path, 50);
                results.push({
                    folder: folder.path,
                    folderName: folder.name,
                    count: emails.length,
                    success: true
                });
            } catch (error) {
                console.error(`[Email Folder Sync] Failed to sync ${folder.path}:`, error.message);
                results.push({
                    folder: folder.path,
                    folderName: folder.name,
                    error: error.message,
                    success: false
                });
            }
        }

        console.log(`[Email Folder Sync] Completed sync for ${folders.length} folders`);
        return results;

    } catch (error) {
        console.error('[Email Folder Sync] Error syncing all folders:', error.message);
        throw error;
    }
};

const normalizeFolderEmailPagination = (optionsOrLimit) => {
    if (typeof optionsOrLimit === 'number') {
        const pageSize = Math.max(1, Math.min(Number(optionsOrLimit) || 50, 100));
        return { page: 1, pageSize, offset: 0, q: '' };
    }

    const page = Math.max(1, Number(optionsOrLimit?.page) || 1);
    const pageSizeSource = optionsOrLimit?.pageSize ?? optionsOrLimit?.limit ?? 50;
    const pageSize = Math.max(1, Math.min(Number(pageSizeSource) || 50, 100));
    const offset = (page - 1) * pageSize;
    const q = String(optionsOrLimit?.q || '').trim();
    return { page, pageSize, offset, q };
};

const mapFolderEmailRow = (row) => {
    let flags = [];
    try {
        if (row.flags) {
            // Handle potential double-escaped strings or invalid JSON
            if (typeof row.flags === 'string') {
                flags = JSON.parse(row.flags);
            } else {
                // If it's already an object/array (some drivers might parse JSON columns automatically)
                flags = row.flags;
            }
        }
    } catch (e) {
        console.warn(`Error parsing flags for email ${row.id}: ${row.flags}`, e.message);
        // Fallback: try to just return it as a single item if it looks like a string
        if (typeof row.flags === 'string') {
            flags = [row.flags];
        }
    }

    return {
        id: row.id,
        uid: row.uid,
        messageId: row.message_id,
        from: row.from_address,
        to: row.to_address,
        subject: row.subject,
        body: row.body,
        snippet: row.snippet || toSnippet(row.body),
        date: row.email_date,
        isRead: row.is_read === 1,
        hasAttachments: row.has_attachments === 1,
        flags: Array.isArray(flags) ? flags : [],
        folderPath: row.folder_path,
        providerThreadId: row.provider_thread_id || null,
        categoryKey: row.category_key || 'primary',
        threadId: row.thread_id || null,
        labels: Array.isArray(row.labels) ? row.labels : [],
        fetchedAt: row.fetched_at
    };
};

const attachLabelsToEmails = async (rows, tenantId) => {
    if (!Array.isArray(rows) || rows.length === 0) return rows || [];
    const emailIds = rows.map((row) => Number(row.id)).filter((id) => Number.isFinite(id) && id > 0);
    if (emailIds.length === 0) return rows;

    const placeholders = emailIds.map(() => '?').join(', ');
    const labelQueryResult = await pool.query(
        `SELECT
            eml.email_id,
            epl.id AS label_id,
            epl.provider_label_id,
            epl.display_name,
            epl.label_type,
            epl.category_key,
            epl.color_hex,
            epl.is_visible
         FROM email_message_labels eml
         INNER JOIN email_provider_labels epl ON epl.id = eml.label_id
         WHERE eml.tenant_id <=> ? AND eml.email_id IN (${placeholders})
         ORDER BY epl.display_name ASC`,
        [tenantId, ...emailIds]
    );
    const labelRows = Array.isArray(labelQueryResult?.[0]) ? labelQueryResult[0] : [];

    const labelsByEmailId = new Map();
    for (const row of labelRows) {
        const current = labelsByEmailId.get(row.email_id) || [];
        current.push({
            id: row.label_id,
            providerLabelId: row.provider_label_id,
            displayName: row.display_name,
            labelType: row.label_type,
            categoryKey: row.category_key,
            colorHex: row.color_hex,
            isVisible: row.is_visible === 1
        });
        labelsByEmailId.set(row.email_id, current);
    }

    return rows.map((row) => ({
        ...row,
        labels: labelsByEmailId.get(row.id) || []
    }));
};

/**
 * Get paginated emails from a specific folder.
 * @param {string} userId - User ID
 * @param {string} folderPath - Folder path
 * @param {number|{page?: number, pageSize?: number, limit?: number}} optionsOrLimit - Pagination options
 * @returns {Promise<{emails: Array, pagination: {page: number, pageSize: number, total: number, totalPages: number}}>}
 */
export const getFolderEmails = async (userId, folderPath, optionsOrLimit = 50) => {
    const tenantId = await getTenantIdForUser(userId);
    const { page, pageSize, offset, q } = normalizeFolderEmailPagination(optionsOrLimit);
    const likeKeyword = `%${q}%`;
    const whereClause = q
        ? `WHERE tenant_id <=> ? AND user_id = ? AND folder_path = ?
           AND (
             subject LIKE ?
             OR from_address LIKE ?
             OR to_address LIKE ?
             OR body LIKE ?
           )`
        : `WHERE tenant_id <=> ? AND user_id = ? AND folder_path = ?`;
    const whereParams = q
        ? [tenantId, userId, folderPath, likeKeyword, likeKeyword, likeKeyword, likeKeyword]
        : [tenantId, userId, folderPath];

    const [[totalRow]] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM emails
         ${whereClause}`,
        whereParams
    );
    const total = Number(totalRow?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    const [rows] = await pool.query(
        `SELECT id, uid, message_id, from_address, to_address, subject, body, snippet, email_date, is_read, has_attachments, flags, folder_path, provider_thread_id, category_key, thread_id, fetched_at
         FROM emails 
         ${whereClause}
         ORDER BY email_date DESC 
         LIMIT ? OFFSET ?`,
        [...whereParams, pageSize, offset]
    );
    const rowsWithLabels = await attachLabelsToEmails(rows, tenantId);

    return {
        emails: rowsWithLabels.map(mapFolderEmailRow),
        pagination: {
            page,
            pageSize,
            total,
            totalPages
        }
    };
};

const normalizeMailboxQueryOptions = (options = {}) => {
    const page = Math.max(1, Number(options.page) || 1);
    const pageSize = Math.max(1, Math.min(Number(options.pageSize ?? options.limit) || 50, 100));
    const offset = (page - 1) * pageSize;
    const q = String(options.q || '').trim();
    const folderPath = String(options.folderPath || '').trim();
    const categoryKey = String(options.categoryKey || '').trim().toLowerCase();
    const labelId = Number(options.labelId) || 0;
    const threadId = Number(options.threadId) || 0;
    return { page, pageSize, offset, q, folderPath, categoryKey, labelId, threadId };
};

export const getMailboxEmails = async (userId, options = {}) => {
    const tenantId = await getTenantIdForUser(userId);
    const { page, pageSize, offset, q, folderPath, categoryKey, labelId, threadId } = normalizeMailboxQueryOptions(options);
    const whereClauses = ['e.tenant_id <=> ?', 'e.user_id = ?'];
    const whereParams = [tenantId, userId];

    if (folderPath && folderPath.toUpperCase() !== 'ALL_MAIL' && folderPath.toUpperCase() !== 'ALL') {
        whereClauses.push('e.folder_path = ?');
        whereParams.push(folderPath);
    }
    if (EMAIL_CATEGORY_KEYS.includes(categoryKey) && categoryKey !== 'other') {
        whereClauses.push('e.category_key = ?');
        whereParams.push(categoryKey);
    } else if (categoryKey === 'other') {
        whereClauses.push("e.category_key = 'other'");
    }
    if (labelId > 0) {
        whereClauses.push('EXISTS (SELECT 1 FROM email_message_labels eml WHERE eml.tenant_id <=> ? AND eml.email_id = e.id AND eml.label_id = ?)');
        whereParams.push(tenantId, labelId);
    }
    if (threadId > 0) {
        whereClauses.push('e.thread_id = ?');
        whereParams.push(threadId);
    }
    if (q) {
        const likeKeyword = `%${q}%`;
        whereClauses.push('(e.subject LIKE ? OR e.from_address LIKE ? OR e.to_address LIKE ? OR e.body LIKE ? OR e.snippet LIKE ?)');
        whereParams.push(likeKeyword, likeKeyword, likeKeyword, likeKeyword, likeKeyword);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [[countRow]] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM emails e
         ${whereSql}`,
        whereParams
    );
    const total = Number(countRow?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    const [rows] = await pool.query(
        `SELECT
            e.id,
            e.uid,
            e.message_id,
            e.from_address,
            e.to_address,
            e.subject,
            e.body,
            e.snippet,
            e.email_date,
            e.is_read,
            e.has_attachments,
            e.flags,
            e.folder_path,
            e.provider_thread_id,
            e.category_key,
            e.thread_id,
            e.fetched_at
         FROM emails e
         ${whereSql}
         ORDER BY e.email_date DESC, e.id DESC
         LIMIT ? OFFSET ?`,
        [...whereParams, pageSize, offset]
    );
    const rowsWithLabels = await attachLabelsToEmails(rows, tenantId);

    return {
        emails: rowsWithLabels.map(mapFolderEmailRow),
        pagination: {
            page,
            pageSize,
            total,
            totalPages
        }
    };
};

const FLAG_SEEN = '\\Seen';
const FLAG_STARRED = '\\Flagged';

const parseFlags = (rawFlags) => {
    if (!rawFlags) return [];
    if (Array.isArray(rawFlags)) return rawFlags;
    try {
        const parsed = JSON.parse(rawFlags);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const updateFlagCollection = (flags, targetFlag, enabled) => {
    const next = new Set(flags.map((flag) => String(flag)));
    if (enabled) next.add(targetFlag);
    else next.delete(targetFlag);
    return Array.from(next);
};

const withImapConnection = async (userId, work) => {
    const imapConfig = await getImapConfig(userId);
    const connection = await imaps.connect(imapConfig);
    try {
        return await work(connection);
    } finally {
        try {
            await connection.end();
        } catch {
            // Ignore cleanup errors.
        }
    }
};

const getUserEmailRecord = async (userId, emailId) => {
    const tenantId = await getTenantIdForUser(userId);
    const [[row]] = await pool.query(
        `SELECT id, uid, folder_path, flags, is_read, category_key
         FROM emails
         WHERE tenant_id <=> ? AND user_id = ? AND id = ?
         LIMIT 1`,
        [tenantId, userId, emailId]
    );
    if (!row) {
        throw new Error('Email not found for current user.');
    }
    return { ...row, tenant_id: tenantId };
};

const delImapFlag = (connection, uid, flag) => {
    return new Promise((resolve, reject) => {
        connection.imap.delFlags(uid, [flag], (error) => {
            if (error) {
                reject(error);
                return;
            }
            resolve();
        });
    });
};

const moveImapMessage = (connection, uid, targetFolderPath) => {
    return new Promise((resolve, reject) => {
        connection.imap.move(uid, targetFolderPath, (error) => {
            if (error) {
                reject(error);
                return;
            }
            resolve();
        });
    });
};

export const setEmailReadStatus = async (userId, emailId, isRead) => {
    const emailRow = await getUserEmailRecord(userId, emailId);
    const nextRead = Boolean(isRead);
    const currentFlags = parseFlags(emailRow.flags);
    const nextFlags = updateFlagCollection(currentFlags, FLAG_SEEN, nextRead);

    await withImapConnection(userId, async (connection) => {
        await connection.openBox(emailRow.folder_path);
        if (nextRead) {
            await connection.addFlags(emailRow.uid, FLAG_SEEN);
            return;
        }
        await delImapFlag(connection, emailRow.uid, FLAG_SEEN);
    });

    await pool.query(
        `UPDATE emails
         SET is_read = ?, flags = ?, updated_at = NOW()
         WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
        [nextRead ? 1 : 0, JSON.stringify(nextFlags), emailRow.tenant_id, userId, emailId]
    );

    return {
        id: Number(emailId),
        isRead: nextRead,
        flags: nextFlags
    };
};

export const setEmailStarStatus = async (userId, emailId, starred) => {
    const emailRow = await getUserEmailRecord(userId, emailId);
    const nextStarred = Boolean(starred);
    const currentFlags = parseFlags(emailRow.flags);
    const nextFlags = updateFlagCollection(currentFlags, FLAG_STARRED, nextStarred);

    await withImapConnection(userId, async (connection) => {
        await connection.openBox(emailRow.folder_path);
        if (nextStarred) {
            await connection.addFlags(emailRow.uid, FLAG_STARRED);
            return;
        }
        await delImapFlag(connection, emailRow.uid, FLAG_STARRED);
    });

    await pool.query(
        `UPDATE emails
         SET flags = ?, updated_at = NOW()
         WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
        [JSON.stringify(nextFlags), emailRow.tenant_id, userId, emailId]
    );

    return {
        id: Number(emailId),
        starred: nextStarred,
        flags: nextFlags
    };
};

export const moveEmailToFolder = async (userId, emailId, targetFolderPath) => {
    const targetFolder = String(targetFolderPath || '').trim();
    if (!targetFolder) {
        throw new Error('Target folder path is required.');
    }

    const emailRow = await getUserEmailRecord(userId, emailId);
    if (emailRow.folder_path === targetFolder) {
        return {
            id: Number(emailId),
            folderPath: targetFolder
        };
    }

    await withImapConnection(userId, async (connection) => {
        await connection.openBox(emailRow.folder_path);
        await moveImapMessage(connection, emailRow.uid, targetFolder);
    });

    try {
        await pool.query(
            `UPDATE emails
             SET folder_path = ?, updated_at = NOW()
             WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
            [targetFolder, emailRow.tenant_id, userId, emailId]
        );
    } catch (error) {
        if (error?.code === 'ER_DUP_ENTRY') {
            await pool.query('DELETE FROM emails WHERE tenant_id <=> ? AND user_id = ? AND id = ?', [emailRow.tenant_id, userId, emailId]);
        } else {
            throw error;
        }
    }

    return {
        id: Number(emailId),
        folderPath: targetFolder
    };
};

export const moveEmailToTrash = async (userId, emailId) => {
    const folders = await getUserFolders(userId);
    const trashFolder = folders.find((folder) => String(folder.type || '').toLowerCase() === 'trash')
        || folders.find((folder) => /trash|deleted/i.test(String(folder.path || '')));
    const trashPath = trashFolder?.path || 'Trash';
    return moveEmailToFolder(userId, emailId, trashPath);
};

export const getEmailLabels = async (userId, options = {}) => {
    const tenantId = await getTenantIdForUser(userId);
    const categoryKey = String(options.categoryKey || '').trim().toLowerCase();
    const visibleOnly = Boolean(options.visibleOnly);
    const where = ['tenant_id <=> ?', 'user_id = ?'];
    const params = [tenantId, userId];
    if (EMAIL_CATEGORY_KEYS.includes(categoryKey)) {
        where.push('category_key = ?');
        params.push(categoryKey);
    }
    if (visibleOnly) {
        where.push('is_visible = 1');
    }
    const [rows] = await pool.query(
        `SELECT id, provider_label_id, display_name, label_type, category_key, color_hex, is_visible, created_at, updated_at
         FROM email_provider_labels
         WHERE ${where.join(' AND ')}
         ORDER BY label_type ASC, display_name ASC`,
        params
    );
    return rows.map((row) => ({
        id: row.id,
        providerLabelId: row.provider_label_id,
        displayName: row.display_name,
        labelType: row.label_type,
        categoryKey: row.category_key,
        colorHex: row.color_hex,
        isVisible: row.is_visible === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    }));
};

export const setEmailLabels = async (userId, emailId, labelIds = []) => {
    const emailRow = await getUserEmailRecord(userId, emailId);
    const normalizedLabelIds = Array.from(new Set((Array.isArray(labelIds) ? labelIds : [])
        .map((labelId) => Number(labelId))
        .filter((labelId) => Number.isFinite(labelId) && labelId > 0)));

    if (normalizedLabelIds.length === 0) {
        await syncEmailLabelMappings(emailRow.id, emailRow.tenant_id, []);
        return { id: Number(emailId), labelIds: [], categoryKey: emailRow.category_key || 'primary' };
    }

    const placeholders = normalizedLabelIds.map(() => '?').join(', ');
    const [rows] = await pool.query(
        `SELECT id, category_key
         FROM email_provider_labels
         WHERE tenant_id <=> ? AND user_id = ? AND id IN (${placeholders})`,
        [emailRow.tenant_id, userId, ...normalizedLabelIds]
    );
    const validLabelIds = rows.map((row) => Number(row.id)).filter((id) => Number.isFinite(id) && id > 0);
    await syncEmailLabelMappings(emailRow.id, emailRow.tenant_id, validLabelIds);

    const labelCategory = rows.map((row) => String(row.category_key || '').toLowerCase()).find((key) => EMAIL_CATEGORY_KEYS.includes(key));
    const nextCategory = labelCategory || emailRow.category_key || 'primary';
    await pool.query(
        `UPDATE emails
         SET category_key = ?, updated_at = NOW()
         WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
        [nextCategory, emailRow.tenant_id, userId, emailId]
    );

    return { id: Number(emailId), labelIds: validLabelIds, categoryKey: nextCategory };
};

export const getThreadEmails = async (userId, threadId, options = {}) => {
    return getMailboxEmails(userId, {
        page: options.page,
        pageSize: options.pageSize,
        q: options.q,
        threadId
    });
};

export const getCategoryEmails = async (userId, categoryKey, options = {}) => {
    return getMailboxEmails(userId, {
        page: options.page,
        pageSize: options.pageSize,
        q: options.q,
        categoryKey,
        folderPath: options.folderPath,
        labelId: options.labelId
    });
};

export const batchEmailAction = async (userId, payload = {}) => {
    const action = String(payload.action || '').trim().toLowerCase();
    const emailIds = Array.from(new Set((Array.isArray(payload.emailIds) ? payload.emailIds : [])
        .map((emailId) => Number(emailId))
        .filter((emailId) => Number.isFinite(emailId) && emailId > 0)));
    if (!action) throw new Error('Batch action is required.');
    if (emailIds.length === 0) throw new Error('No email ids provided for batch action.');

    let archiveFolderPath = null;
    if (action === 'archive') {
        const folders = await getUserFolders(userId);
        archiveFolderPath = folders.find((folder) => String(folder.type || '').toLowerCase() === 'archive')
            ?.path || folders.find((folder) => /all mail|archive/i.test(String(folder.path || '')))?.path || 'Archive';
    }

    const results = [];
    for (const emailId of emailIds) {
        try {
            if (action === 'mark_read') {
                await setEmailReadStatus(userId, emailId, true);
            } else if (action === 'mark_unread') {
                await setEmailReadStatus(userId, emailId, false);
            } else if (action === 'star') {
                await setEmailStarStatus(userId, emailId, true);
            } else if (action === 'unstar') {
                await setEmailStarStatus(userId, emailId, false);
            } else if (action === 'archive') {
                await moveEmailToFolder(userId, emailId, archiveFolderPath);
            } else if (action === 'trash') {
                await moveEmailToTrash(userId, emailId);
            } else if (action === 'move') {
                const targetFolderPath = String(payload.targetFolderPath || '').trim();
                if (!targetFolderPath) throw new Error('Target folder path is required for move action.');
                await moveEmailToFolder(userId, emailId, targetFolderPath);
            } else {
                throw new Error(`Unsupported batch action: ${action}`);
            }
            results.push({ emailId, success: true });
        } catch (error) {
            results.push({ emailId, success: false, error: error?.message || 'Action failed.' });
        }
    }

    return {
        action,
        total: emailIds.length,
        succeeded: results.filter((item) => item.success).length,
        failed: results.filter((item) => !item.success).length,
        results
    };
};

export const syncProviderMetadata = async (userId, options = {}) => {
    const tenantId = await getTenantIdForUser(userId);
    const limit = Math.max(1, Math.min(Number(options.limit) || 500, 2000));
    const [rows] = await pool.query(
        `SELECT id, folder_path, category_key
         FROM emails
         WHERE tenant_id <=> ? AND user_id = ?
         ORDER BY email_date DESC, id DESC
         LIMIT ?`,
        [tenantId, userId, limit]
    );
    let updated = 0;
    for (const row of rows) {
        const providerLabels = normalizeProviderLabels([], row.folder_path);
        const categoryKey = deriveCategoryKey(providerLabels, row.folder_path);
        const labelIds = [];
        for (const providerLabelId of providerLabels) {
            const labelId = await upsertProviderLabel(userId, tenantId, providerLabelId, categoryKey);
            if (labelId) labelIds.push(labelId);
        }
        await syncEmailLabelMappings(row.id, tenantId, labelIds);
        if (row.category_key !== categoryKey) {
            await pool.query(
                `UPDATE emails
                 SET category_key = ?, updated_at = NOW()
                 WHERE tenant_id <=> ? AND user_id = ? AND id = ?`,
                [categoryKey, tenantId, userId, row.id]
            );
        }
        updated += 1;
    }
    return {
        success: true,
        scanned: rows.length,
        updated
    };
};

/**
 * Get sync status for all folders
 * @param {string} userId - User ID
 * @returns {Promise<Array>} Array of sync states
 */
export const getFolderSyncStatus = async (userId) => {
    const tenantId = await getTenantIdForUser(userId);
    const [rows] = await pool.query(
        `SELECT folder_path, last_synced_uid, last_sync_time, email_count
         FROM email_folder_sync_state
         WHERE tenant_id <=> ? AND user_id = ?
         ORDER BY last_sync_time DESC`,
        [tenantId, userId]
    );

    return rows.map(row => ({
        folderPath: row.folder_path,
        lastSyncedUid: row.last_synced_uid,
        lastSyncTime: row.last_sync_time,
        emailCount: row.email_count
    }));
};
