import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import EmailInbox from './EmailInbox.tsx';

jest.mock('../../services/api', () => ({
  api: {
    getMailboxEmails: jest.fn(),
    setEmailReadStatus: jest.fn(),
    setEmailStarStatus: jest.fn(),
    moveEmailToFolder: jest.fn(),
    moveEmailToTrash: jest.fn(),
    runBatchEmailAction: jest.fn()
  }
}));

import { api } from '../../services/api';

const mockApi = api as jest.Mocked<typeof api>;

const buildResponse = () => ({
  emails: [{
    id: 1,
    uid: 1001,
    messageId: 'msg-1',
    from: 'Alice <alice@example.com>',
    to: 'me@example.com',
    subject: 'Invoice Reminder',
    date: new Date('2026-01-01T10:00:00Z').toISOString(),
    body: '<p>hello</p>',
    flags: [],
    isRead: false,
    hasAttachments: false,
    folderPath: 'INBOX'
  }],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    totalPages: 1
  }
});

describe('EmailInbox', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.getMailboxEmails.mockResolvedValue(buildResponse());
    mockApi.setEmailReadStatus.mockResolvedValue({ success: true, id: 1, isRead: true, flags: ['\\Seen'] });
    mockApi.setEmailStarStatus.mockResolvedValue({ success: true, id: 1, starred: true, flags: ['\\Flagged'] });
    mockApi.moveEmailToFolder.mockResolvedValue({ success: true, id: 1, folderPath: 'Archive' });
    mockApi.moveEmailToTrash.mockResolvedValue({ success: true, id: 1, folderPath: 'Trash' });
    mockApi.runBatchEmailAction.mockResolvedValue({ success: true, action: 'archive', total: 1, succeeded: 1, failed: 0, results: [] });
    window.localStorage.clear();
  });

  it('queries mailbox emails with folder/category/search filters', async () => {
    render(<EmailInbox folderPath="INBOX" categoryKey="updates" labelId={3} globalSearchKeyword="invoice" />);

    await waitFor(() => {
      expect(mockApi.getMailboxEmails).toHaveBeenCalledWith({
        page: 1,
        pageSize: 30,
        q: 'invoice',
        folderPath: 'INBOX',
        categoryKey: 'updates',
        labelId: 3
      });
    });
  });

  it('persists density preference when switched to compact', async () => {
    render(<EmailInbox folderPath="INBOX" />);

    await waitFor(() => expect(mockApi.getMailboxEmails).toHaveBeenCalled());

    fireEvent.click(await screen.findByRole('button', { name: 'Compact' }));

    expect(window.localStorage.getItem('mailbox.inbox.density')).toBe('compact');
  });

  it('marks email as read and updates UI status', async () => {
    render(<EmailInbox folderPath="INBOX" />);

    const markReadButton = await screen.findByRole('button', { name: 'Mark as read' });
    fireEvent.click(markReadButton);

    await waitFor(() => {
      expect(mockApi.setEmailReadStatus).toHaveBeenCalledWith(1, true);
    });
    expect(await screen.findByRole('button', { name: 'Mark as unread' })).toBeInTheDocument();
  });

  it('shows error when mark-as-read request fails', async () => {
    mockApi.setEmailReadStatus.mockRejectedValueOnce(new Error('IMAP unavailable'));
    render(<EmailInbox folderPath="INBOX" />);

    const markReadButton = await screen.findByRole('button', { name: 'Mark as read' });
    fireEvent.click(markReadButton);

    await waitFor(() => {
      expect(screen.getByText('IMAP unavailable')).toBeInTheDocument();
    });
  });

  it('keeps move submenu usable and moves via context menu', async () => {
    render(
      <EmailInbox
        folderPath="INBOX"
        availableFolders={[
          { path: 'INBOX', name: 'Inbox' },
          { path: 'Archive', name: 'Archive' }
        ]}
      />
    );

    const subject = await screen.findByText('Invoice Reminder');
    fireEvent.contextMenu(subject);

    const moveToButton = await screen.findByText('Move To');
    fireEvent.click(moveToButton);
    const archiveTarget = await screen.findByRole('menuitem', { name: 'Archive' });
    fireEvent.click(archiveTarget);

    await waitFor(() => {
      expect(mockApi.moveEmailToFolder).toHaveBeenCalledWith(1, 'Archive');
    });
  });

  it('keeps move submenu open when scrolling folder list', async () => {
    render(
      <EmailInbox
        folderPath="INBOX"
        availableFolders={[
          { path: 'INBOX', name: 'Inbox' },
          { path: 'Archive', name: 'Archive' },
          { path: 'Finance', name: 'Finance' }
        ]}
      />
    );

    const subject = await screen.findByText('Invoice Reminder');
    fireEvent.contextMenu(subject);
    fireEvent.click(await screen.findByText('Move To'));

    const moveMenu = await screen.findByLabelText('Move email to folder');
    fireEvent.scroll(moveMenu);

    expect(screen.getByLabelText('Move email to folder')).toBeInTheDocument();
  });

  it('runs batch unstar action for selected emails', async () => {
    render(<EmailInbox folderPath="INBOX" />);

    const selectButton = await screen.findByRole('button', { name: 'Select email' });
    fireEvent.click(selectButton);
    const unstarButton = await screen.findByRole('button', { name: 'Unstar' });
    fireEvent.click(unstarButton);

    await waitFor(() => {
      expect(mockApi.runBatchEmailAction).toHaveBeenCalledWith({
        action: 'unstar',
        emailIds: [1],
        targetFolderPath: undefined
      });
    });
  });

  it('runs batch move action with selected folder', async () => {
    render(
      <EmailInbox
        folderPath="INBOX"
        availableFolders={[
          { path: 'INBOX', name: 'Inbox' },
          { path: 'Archive', name: 'Archive' }
        ]}
      />
    );

    const selectButton = await screen.findByRole('button', { name: 'Select email' });
    fireEvent.click(selectButton);
    fireEvent.change(screen.getByLabelText('Batch move target folder'), { target: { value: 'Archive' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));

    await waitFor(() => {
      expect(mockApi.runBatchEmailAction).toHaveBeenCalledWith({
        action: 'move',
        emailIds: [1],
        targetFolderPath: 'Archive'
      });
    });
  });

  it('auto marks email as read when opening reader', async () => {
    render(<EmailInbox folderPath="INBOX" />);

    fireEvent.click(await screen.findByText('Invoice Reminder'));
    await waitFor(() => {
      expect(mockApi.setEmailReadStatus).toHaveBeenCalledWith(1, true);
    });
  });
});
