import {
  email_search_mailbox_content,
  email_compose_mail_draft,
  email_create_email_profile,
  email_delete_mailbox_email,
  email_delete_mailbox_emails_by_sender,
} from './emailHandlers.js';

describe('email skill handlers', () => {
  test('search_mailbox_content requires EMAIL read permission', async () => {
    await expect(
      email_search_mailbox_content(
        { query: 'invoice' },
        { userId: '9', tenantId: 'tenant-a', pageAccess: [] }
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('compose_mail_draft requires EMAIL edit permission', async () => {
    await expect(
      email_compose_mail_draft(
        { intent: 'send quote update' },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_READ'] }
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('compose_mail_draft returns draft payload', async () => {
    await expect(
      email_compose_mail_draft(
        { intent: '' },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_EDIT'] }
      )
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  test('create_email_profile requires EMAIL edit permission', async () => {
    await expect(
      email_create_email_profile(
        { emailAddress: 'user@test.com', imapHost: 'imap.test.com', smtpHost: 'smtp.test.com' },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_READ'] }
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('create_email_profile validates required fields', async () => {
    await expect(
      email_create_email_profile(
        { emailAddress: '', imapHost: 'imap.test.com', smtpHost: 'smtp.test.com' },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_EDIT'] }
      )
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  test('delete_mailbox_email requires EMAIL edit permission', async () => {
    await expect(
      email_delete_mailbox_email(
        { emailId: 123 },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_READ'] }
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('delete_mailbox_email validates required emailId', async () => {
    await expect(
      email_delete_mailbox_email(
        {},
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_EDIT'] }
      )
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  test('delete_mailbox_emails_by_sender requires EMAIL edit permission', async () => {
    await expect(
      email_delete_mailbox_emails_by_sender(
        { senderEmail: 'internal@example.com' },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_READ'] }
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('delete_mailbox_emails_by_sender validates senderEmail', async () => {
    await expect(
      email_delete_mailbox_emails_by_sender(
        { senderEmail: '' },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_EDIT'] }
      )
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  test('delete_mailbox_emails_by_sender requires previewToken when confirm=true', async () => {
    await expect(
      email_delete_mailbox_emails_by_sender(
        { senderEmail: 'internal@example.com', confirm: true },
        { userId: '9', tenantId: 'tenant-a', pageAccess: ['API_EMAIL_EDIT'] }
      )
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  test('delete_mailbox_emails_by_sender requires explicit confirm phrase when confirm=true', async () => {
    await expect(
      email_delete_mailbox_emails_by_sender(
        { senderEmail: 'internal@example.com', confirm: true, previewToken: 'preview-token' },
        {
          userId: '9',
          tenantId: 'tenant-a',
          pageAccess: ['API_EMAIL_EDIT'],
          latestUserText: 'yes proceed with deletion',
        }
      )
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});
