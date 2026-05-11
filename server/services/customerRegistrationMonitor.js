
import Imap from 'imap';
import { simpleParser } from 'mailparser';
import prisma from '../utils/prisma.js';
import { getActiveAiModel, callAiModelForJson } from '../utils/aiModelHelper.js';
import { getCustomerExtractionPrompt } from '../utils/aiPrompts.js';
import { sendEmail } from '../emailService.js';
import { createNotification } from '../modules/notifications/notification.service.js';
import { requireTenantId } from '../utils/tenantScope.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('customer-registration');
import { listEnabledRegistrationMailConfigsForMonitor } from '../modules/customers/customerRegistrationMailConfig.service.js';

/**
 * Customer Registration Email Monitor
 * Automatically checks for new customer registration emails and creates customers
 */

let monitorInterval = null;
const CHECK_INTERVAL = 5 * 60 * 1000; // Check every 5 minutes
const ADMIN_ROLE_NAMES = ['Admin', '管理员'];

const isValidEmailAddress = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

/**
 * True when host, user, and password are non-empty after trim and password is not a failed-decrypt blob.
 */
function isCustomerRegistrationImapConfigured(config) {
    const host = String(config?.cust_reg_imap_host ?? '').trim();
    const user = String(config?.cust_reg_imap_user ?? '').trim();
    const pass = String(config?.cust_reg_imap_pass ?? '').trim();
    return host.length > 0 && user.length > 0 && pass.length > 0;
}

const escapeHtml = (value) =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const normalizeOptionalText = (value) => {
    const text = String(value ?? '').trim();
    return text.length > 0 ? text : '-';
};

const buildAdminRoleFilters = (adminRoleRows) => ([
    ...adminRoleRows.map((role) => ({ role_ids: { array_contains: role.id } })),
    ...ADMIN_ROLE_NAMES.map((roleName) => ({ role_ids: { array_contains: roleName } }))
]);

const buildAdminNewCustomerNotificationHtml = (customer, extractedData = {}) => {
    const companyName = normalizeOptionalText(customer?.company_name);
    const contactPerson = normalizeOptionalText(extractedData.contactPerson);
    const contactEmail = normalizeOptionalText(extractedData.email);
    const contactPhone = normalizeOptionalText(extractedData.phone);
    const industry = normalizeOptionalText(customer?.industry);
    const website = normalizeOptionalText(customer?.website);
    const address = normalizeOptionalText(extractedData.address);
    const description = normalizeOptionalText(extractedData.description);

    return `
      <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
        <h2 style="margin: 0 0 12px;">New Customer Auto-Created From Email</h2>
        <p style="margin: 0 0 16px;">
          A new customer has been created automatically by the registration email monitor.
        </p>
        <table style="border-collapse: collapse; width: 100%; max-width: 720px;">
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Customer ID</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(customer?.id ?? '-')}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Company Name</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(companyName)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Contact Person</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(contactPerson)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Contact Email</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(contactEmail)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Contact Phone</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(contactPhone)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Industry</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(industry)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Website</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(website)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Address</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(address)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Summary</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(description)}</td></tr>
          <tr><td style="padding: 6px 10px; border: 1px solid #e5e7eb; font-weight: 600;">Created At</td><td style="padding: 6px 10px; border: 1px solid #e5e7eb;">${escapeHtml(new Date().toISOString())}</td></tr>
        </table>
      </div>
    `;
};

export async function getAdminUsersForAutoCreatedCustomerNotification(tenantId) {
    const tid = requireTenantId(tenantId, 'customerRegistrationMonitor.getAdminUsersForAutoCreatedCustomerNotification');
    const adminRoles = await prisma.roles.findMany({
        where: {
            tenant_id: tid,
            name: {
                in: ADMIN_ROLE_NAMES
            }
        },
        select: {
            id: true
        }
    });

    const roleFilters = buildAdminRoleFilters(adminRoles);

    if (roleFilters.length === 0) return [];

    return prisma.users.findMany({
        where: {
            tenant_id: tid,
            OR: roleFilters
        },
        select: {
            id: true,
            name: true,
            email: true
        }
    });
}

export async function getAdminNotificationRecipients(tenantId) {
    const users = await getAdminUsersForAutoCreatedCustomerNotification(tenantId);

    return Array.from(
        new Set(
            users
                .map((user) => String(user?.email || '').trim())
                .filter((email) => isValidEmailAddress(email))
        )
    );
}

export async function notifyAdminsInAppOfAutoCreatedCustomer(customer, tenantId) {
    const users = await getAdminUsersForAutoCreatedCustomerNotification(tenantId);
    if (!users.length) return;

    const customerId = Number.parseInt(String(customer?.id ?? ''), 10);
    if (!Number.isFinite(customerId)) return;
    const companyName = String(customer?.company_name || 'Unknown Company').trim() || 'Unknown Company';
    const title = 'New Customer Auto-Created';
    const message = `A new customer "${companyName}" was auto-created from parsed email.`;
    const link = `/customers?customerId=${customerId}`;
    const metadata = {
        customer_id: customerId,
        customer_name: companyName,
        source: 'customer_registration_email_monitor'
    };

    const results = await Promise.allSettled(
        users.map((user) => createNotification(user.id, 'info', title, message, link, metadata))
    );
    const failedCount = results.filter((result) => result.status === 'rejected').length;
    if (failedCount > 0) {
        console.warn(`[Customer Registration Monitor] Failed to create ${failedCount}/${users.length} in-app admin notification(s)`);
    } else {
        console.log(`[Customer Registration Monitor] Created in-app notifications for ${users.length} admin recipient(s)`);
    }
}

export async function notifyAdminsOfAutoCreatedCustomer(customer, extractedData = {}, tenantId) {
    const users = await getAdminUsersForAutoCreatedCustomerNotification(tenantId);
    if (!users.length) {
        console.log('[Customer Registration Monitor] No admin recipients found for auto-created customer notification');
        return;
    }

    const recipients = Array.from(
        new Set(
            users
                .map((user) => String(user?.email || '').trim())
                .filter((email) => isValidEmailAddress(email))
        )
    );

    const companyName = String(customer?.company_name || 'Unknown Company').trim() || 'Unknown Company';
    const subject = `[DSphere] New Auto-Created Customer: ${companyName}`;
    const html = buildAdminNewCustomerNotificationHtml(customer, extractedData);

    const emailSendResults = await Promise.allSettled(
        recipients.map((email) => sendEmail(email, subject, html))
    );
    const inAppResults = await Promise.allSettled(
        users.map((user) =>
            createNotification(
                user.id,
                'info',
                'New Customer Auto-Created',
                `A new customer "${companyName}" was auto-created from parsed email.`,
                `/customers?customerId=${customer.id}`,
                {
                    customer_id: customer.id,
                    customer_name: companyName,
                    source: 'customer_registration_email_monitor'
                }
            )
        )
    );

    const emailFailedCount = emailSendResults.filter((result) => result.status === 'rejected').length;
    const inAppFailedCount = inAppResults.filter((result) => result.status === 'rejected').length;
    if (emailFailedCount > 0) {
        console.warn(`[Customer Registration Monitor] Failed to send ${emailFailedCount}/${recipients.length} admin notification email(s)`);
    } else {
        console.log(`[Customer Registration Monitor] Sent admin notification to ${recipients.length} recipient(s)`);
    }
    if (inAppFailedCount > 0) {
        console.warn(`[Customer Registration Monitor] Failed to create ${inAppFailedCount}/${users.length} in-app admin notification(s)`);
    } else {
        console.log(`[Customer Registration Monitor] Created in-app notifications for ${users.length} admin recipient(s)`);
    }
}

const toMonitorConfig = (config) => ({
    id: config.id,
    tenantId: config.tenantId,
    name: config.name || `Config ${config.id}`,
    productLineId: config.productLineId || null,
    cust_reg_imap_host: config.imapHost || '',
    cust_reg_imap_port: config.imapPort || '',
    cust_reg_imap_user: config.imapUser || '',
    cust_reg_imap_pass: config.imapPass || '',
    cust_reg_mail_folder: config.mailFolder || 'INBOX',
    cust_reg_subject_filter: config.subjectFilter || '',
    cust_reg_content_keywords: config.contentKeywords || ''
});

const hasValidMonitorMailConfig = (rawConfig) => isCustomerRegistrationImapConfigured(toMonitorConfig(rawConfig));

/**
 * Extract customer information from email using AI
 */
async function extractCustomerInfo(emailContent, aiModel) {
    const prompt = getCustomerExtractionPrompt(emailContent);

    try {
        const customerData = await callAiModelForJson(aiModel, [
            { role: 'user', content: prompt }
        ]);

        // Validate required fields
        if (!customerData.companyName) {
            throw new Error('AI failed to extract company name from email');
        }

        return customerData;
    } catch (error) {
        logger.warn('Failed to extract customer info with AI', { error: error.message });
        throw new Error(`AI extraction failed: ${error.message}`);
    }
}

/**
 * Create a new customer in the database
 */
export async function createCustomerFromEmailRegistration(customerData, context = {}) {
    const tenantId = requireTenantId(context.tenantId, 'customerRegistrationMonitor.createCustomerFromEmailRegistration');
    const productLineId = context.productLineId || null;
    // Create customer with only valid schema fields
    const customer = await prisma.customers.create({
        data: {
            tenant_id: tenantId,
            company_name: customerData.companyName,
            industry: customerData.industry || 'Other',
            website: customerData.website || null,
            phone_number: customerData.phone || null,
            product_line_id: productLineId,
            status: 'New',
            tags: customerData.description ? [customerData.description] : ['Auto-registered via email'],
            created_at: new Date(),
            updated_at: new Date()
        }
    });

    // Create a contact if contact person info is provided
    if (customerData.contactPerson || customerData.email || customerData.phone) {
        try {
            await prisma.contacts.create({
                data: {
                    tenant_id: tenantId,
                    customers: {
                        connect: { id: customer.id }
                    },
                    name: customerData.contactPerson || 'Primary Contact',
                    email: customerData.email || null,
                    phone: customerData.phone || null,
                    role: 'Primary Contact'
                }
            });
            console.log(`✅ Created primary contact for customer: ${customer.company_name}`);
        } catch (contactError) {
            console.warn(`⚠️  Failed to create contact: ${contactError.message}`);
        }
    }

    // Create address if provided
    if (customerData.address) {
        try {
            await prisma.customer_addresses.create({
                data: {
                    tenant_id: tenantId,
                    customers: {
                        connect: { id: customer.id }
                    },
                    type: 'Business',
                    address: customerData.address
                }
            });
            console.log(`✅ Created address for customer: ${customer.company_name}`);
        } catch (addressError) {
            console.warn(`⚠️  Failed to create address: ${addressError.message}`);
        }
    }

    try {
        await notifyAdminsOfAutoCreatedCustomer(customer, customerData, tenantId);
    } catch (notifyError) {
        console.warn(`[Customer Registration Monitor] Failed to notify admins for customer ${customer.id}: ${notifyError.message}`);
    }

    console.log(`✅ Created customer: ${customer.company_name} (ID: ${customer.id})`);
    return customer;
}

/**
 * Mark email as read on the server
 */
function _markEmailAsRead(imap, uid) {
    return new Promise((resolve, reject) => {
        // Add timeout to prevent hanging
        const timeout = setTimeout(() => {
            reject(new Error('Timeout marking email as read'));
        }, 10000); // 10 second timeout

        try {
            console.log(`   Marking email UID ${uid} as read...`);

            imap.addFlags(uid, ['\\Seen'], (err) => {
                clearTimeout(timeout);

                if (err) {
                    console.error(`   ❌ Failed to mark email as read: ${err.message}`);
                    reject(err);
                } else {
                    console.log(`   ✅ Email UID ${uid} marked as read`);
                    resolve();
                }
            });
        } catch (error) {
            clearTimeout(timeout);
            console.error(`   ❌ Error in markEmailAsRead: ${error.message}`);
            reject(error);
        }
    });
}

/**
 * Process a single email without marking as read
 * @returns {Promise<boolean>} true if email should be marked as read, false otherwise
 */
async function processEmailWithoutMarking(uid, emailData, config, aiModel) {
    try {
        const { subject, text, html } = emailData;
        const tenantId = requireTenantId(config.tenantId, 'customerRegistrationMonitor.processEmailWithoutMarking');

        // Check subject filter if configured
        if (config.cust_reg_subject_filter) {
            if (!subject || !subject.includes(config.cust_reg_subject_filter)) {
                console.log(`⏭️  Skipping email (subject filter mismatch): ${subject}`);
                return false; // Don't mark as read - doesn't match filter
            }
        }

        // Extract text content with multiple fallbacks
        let emailContent = text || emailData.textAsHtml || html || '';

        // If we only have HTML, try to extract text from it (basic HTML stripping)
        if (!text && html) {
            emailContent = html
                .replace(/<style[^>]*>.*?<\/style>/gi, '')
                .replace(/<script[^>]*>.*?<\/script>/gi, '')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        if (!emailContent) {
            console.log(`⏭️  Skipping email (no content): ${subject}`);
            console.log(`   Debug - text: ${!!text}, html: ${!!html}, textAsHtml: ${!!emailData.textAsHtml}`);
            return false; // Don't mark as read - no content
        }

        console.log(`📧 Processing email: ${subject}`);
        console.log(`   Content length: ${emailContent.length} characters`);

        // Extract customer info using AI
        const customerData = await extractCustomerInfo(emailContent, aiModel);

        // Check if customer already exists
        const existingCustomer = await prisma.customers.findFirst({
            where: {
                tenant_id: tenantId,
                OR: [
                    { company_name: customerData.companyName },
                    ...(customerData.email
                        ? [{ contacts: { some: { tenant_id: tenantId, email: customerData.email } } }]
                        : [])
                ]
            }
        });

        if (existingCustomer) {
            console.log(`⚠️  Customer already exists: ${customerData.companyName}`);
            return true; // Mark as read - already processed
        }

        // Create new customer
        await createCustomerFromEmailRegistration(customerData, {
            tenantId,
            productLineId: config.productLineId || null,
            configId: config.id || null
        });
        console.log(`✅ Email processed successfully`);

        return true; // Mark as read - successfully processed

    } catch (error) {
        console.error(`❌ Failed to process email:`, error.message);
        return false; // Don't mark as read if processing failed
    }
}

/**
 * Fetch and process unread emails
 */
async function fetchUnreadEmails(config, aiModel) {
    return new Promise((resolve, reject) => {
        // node-imap LOGIN uses escape() on user/password — must be strings (DB may return numbers; decrypt is async and was previously omitted await → Promise)
        const imapUser = String(config.cust_reg_imap_user ?? '');
        const imapPassword = String(config.cust_reg_imap_pass ?? '');
        const imapHost = String(config.cust_reg_imap_host ?? '');
        const imapPort = parseInt(String(config.cust_reg_imap_port ?? '993'), 10) || 993;

        const imap = new Imap({
            user: imapUser,
            password: imapPassword,
            host: imapHost,
            port: imapPort,
            tls: true,
            tlsOptions: { rejectUnauthorized: false }
        });

            imap.once('ready', () => {
            const folder = String(config.cust_reg_mail_folder || 'INBOX');

            imap.openBox(folder, false, (err, _box) => {
                if (err) {
                    imap.end();
                    return reject(err);
                }

                // Search for unread emails
                imap.search(['UNSEEN'], async (err, results) => {
                    if (err) {
                        imap.end();
                        return reject(err);
                    }

                    if (!results || results.length === 0) {
                        console.log('📭 No unread emails found');
                        imap.end();
                        return resolve();
                    }

                    console.log(`📬 Found ${results.length} unread email(s)`);

                    // Track UIDs to mark as read after processing
                    const uidsToMarkAsRead = [];
                    let _processedCount = 0;
                    const _totalEmails = results.length;
                    const processingPromises = []; // To track individual email processing

                    const fetch = imap.fetch(results, {
                        bodies: '',  // Fetch entire message
                        struct: true
                    });

                    fetch.on('message', (msg, _seqno) => {
                        let uid = null;

                        msg.once('attributes', (attrs) => {
                            uid = attrs.uid;
                        });

                        msg.on('body', (stream, _info) => {
                            const promise = new Promise(resolveEmailProcessing => {
                                simpleParser(stream, async (err, parsed) => {
                                    if (err) {
                                        console.error('❌ Failed to parse email:', err.message);
                                        _processedCount++;
                                        resolveEmailProcessing();
                                        return;
                                    }

                                    if (!uid) {
                                        console.error('No UID available for email');
                                        _processedCount++;
                                        resolveEmailProcessing();
                                        return;
                                    }

                                    // Debug: Log parsed email structure
                                    console.log(`📧 Parsed email - Subject: ${parsed.subject}, Has Text: ${!!parsed.text}, Has HTML: ${!!parsed.html}, Has TextAsHtml: ${!!parsed.textAsHtml}`);

                                    // Process email (without marking as read)
                                    const shouldMarkAsRead = await processEmailWithoutMarking(uid, parsed, config, aiModel);

                                    if (shouldMarkAsRead) {
                                        uidsToMarkAsRead.push(uid);
                                    }

                                    _processedCount++;
                                    resolveEmailProcessing();
                                });
                            });
                            processingPromises.push(promise);
                        });
                    });

                    fetch.once('error', (err) => {
                        console.error('❌ Fetch error:', err.message);
                        imap.end();
                        reject(err);
                    });

                    fetch.once('end', async () => {
                        console.log('✅ Finished fetching emails');

                        // Wait for all individual email processing promises to settle
                        await Promise.allSettled(processingPromises);

                        // Now mark all processed emails as read
                        if (uidsToMarkAsRead.length > 0) {
                            console.log(`📝 Marking ${uidsToMarkAsRead.length} email(s) as read...`);

                            imap.addFlags(uidsToMarkAsRead, ['\\Seen'], (err) => {
                                if (err) {
                                    console.error(`❌ Failed to mark emails as read: ${err.message}`);
                                } else {
                                    console.log(`✅ Marked ${uidsToMarkAsRead.length} email(s) as read`);
                                }
                                imap.end();
                                resolve();
                            });
                        } else {
                            console.log('No emails to mark as read');
                            imap.end();
                            resolve();
                        }
                    });
                });
            });
        });

        imap.once('error', (err) => {
            console.error('❌ IMAP connection error:', err.message);
            reject(err);
        });

        imap.once('end', () => {
            console.log('IMAP connection ended');
        });

        imap.connect();
    });
}

/**
 * Check for new registration emails
 */
async function checkRegistrationEmails() {
    try {
        console.log('🔍 Checking for new customer registration emails...');
        const configs = await listEnabledRegistrationMailConfigsForMonitor();
        if (!configs.length) {
            console.log('⚠️  No enabled customer registration mail configs found, skipping check');
            return;
        }

        let validConfigCount = 0;
        for (const rawConfig of configs) {
            const config = toMonitorConfig(rawConfig);
            if (!isCustomerRegistrationImapConfigured(config)) {
                console.log(
                    `⚠️  Skipping config ${config.id} for tenant ${config.tenantId}: IMAP credentials incomplete`
                );
                continue;
            }
            validConfigCount += 1;
            console.log(
                `📮 Processing registration mailbox config ${config.id} (${config.name}) for tenant ${config.tenantId}`
            );
            try {
                const aiModel = await getActiveAiModel('customer registration processing', config.tenantId);
                await fetchUnreadEmails(config, aiModel);
            } catch (configError) {
                console.error(
                    `❌ Failed processing config ${config.id} for tenant ${config.tenantId}: ${configError.message}`
                );
            }
        }
        if (!validConfigCount) {
            console.log('⚠️  No valid enabled customer registration mail configs found, skipping check');
        }

    } catch (error) {
        console.error('❌ Error checking registration emails:', error.message);
    }
}

/**
 * Start the email monitor
 */
export async function startCustomerRegistrationMonitor() {
    if (monitorInterval) {
        console.log('⚠️  Customer registration monitor already running');
        return;
    }
    try {
        const configs = await listEnabledRegistrationMailConfigsForMonitor();
        if (!configs.length) {
            console.log('⏭️  Customer registration monitor not started - no enabled mail configurations');
            return;
        }
        const hasValidConfig = configs.some((config) => hasValidMonitorMailConfig(config));
        if (!hasValidConfig) {
            console.log('⏭️  Customer registration monitor not started - enabled mail configurations are incomplete');
            return;
        }

        console.log('🚀 Starting customer registration email monitor...');
        console.log(`📧 Monitoring enabled mailboxes: ${configs.length}`);
        console.log(`⏰ Check interval: ${CHECK_INTERVAL / 1000 / 60} minutes`);

        // Run immediately on start
        checkRegistrationEmails();

        // Then run on interval
        monitorInterval = setInterval(checkRegistrationEmails, CHECK_INTERVAL);
    } catch (error) {
        console.error('❌ Failed to start customer registration monitor:', error.message);
    }
}

/**
 * Stop the email monitor
 */
export function stopCustomerRegistrationMonitor() {
    if (monitorInterval) {
        clearInterval(monitorInterval);
        monitorInterval = null;
        console.log('🛑 Customer registration email monitor stopped');
    }
}

/**
 * Manually trigger a check (for testing)
 */
export async function manualCheckRegistrationEmails() {
    await checkRegistrationEmails();
}
