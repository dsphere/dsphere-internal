import React from 'react';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('../uicontrols', () => ({
  __esModule: true,
  UiButton: (props: any) => <button {...props} />,
}));

const listWorkspaceFiles = jest.fn();
const readWorkspaceFile = jest.fn();

jest.mock('../../services/api', () => ({
  __esModule: true,
  api: {
    dsphereOrchestrator: {
      listWorkspaceFiles: (...a: unknown[]) => listWorkspaceFiles(...a),
      readWorkspaceFile: (...a: unknown[]) => readWorkspaceFile(...a),
    },
  },
}));

jest.mock('../../contexts/useLanguage', () => {
  const { translations } = require('../../utils/translations');
  const t = (k: string) => String((translations.en as Record<string, string>)[k] ?? k);
  return {
    useLanguage: () => ({ t }),
  };
});

import TaskWorkspaceFiles from './TaskWorkspaceFiles';

beforeEach(() => {
  listWorkspaceFiles.mockReset();
  readWorkspaceFile.mockReset();
});

describe('TaskWorkspaceFiles', () => {
  it('loads the root listing on mount and renders entries', async () => {
    listWorkspaceFiles.mockResolvedValueOnce({
      dir: '',
      entries: [
        { name: 'src', type: 'dir', size: null },
        { name: 'README.md', type: 'file', size: 42 },
      ],
    });
    render(<TaskWorkspaceFiles taskId="t-1" />);
    await waitFor(() => {
      expect(screen.getByText('src')).toBeInTheDocument();
      expect(screen.getByText('README.md')).toBeInTheDocument();
    });
    expect(listWorkspaceFiles).toHaveBeenCalledWith('t-1', '');
  });

  it('expands a directory by fetching its listing lazily', async () => {
    listWorkspaceFiles
      .mockResolvedValueOnce({
        dir: '',
        entries: [{ name: 'src', type: 'dir', size: null }],
      })
      .mockResolvedValueOnce({
        dir: 'src',
        entries: [{ name: 'app.ts', type: 'file', size: 10 }],
      });
    render(<TaskWorkspaceFiles taskId="t-1" />);
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByText('src'));
    });
    await waitFor(() => expect(screen.getByText('app.ts')).toBeInTheDocument());
    expect(listWorkspaceFiles).toHaveBeenNthCalledWith(2, 't-1', 'src');
  });

  it('reads a file and renders its text content when selected', async () => {
    listWorkspaceFiles.mockResolvedValueOnce({
      dir: '',
      entries: [{ name: 'README.md', type: 'file', size: 14 }],
    });
    readWorkspaceFile.mockResolvedValueOnce({
      path: 'README.md',
      size: 14,
      binary: false,
      truncated: false,
      text: '# hello world\n',
    });
    render(<TaskWorkspaceFiles taskId="t-1" />);
    await waitFor(() => expect(screen.getByText('README.md')).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByText('README.md'));
    });
    await waitFor(() => {
      const pre = document.querySelector('pre');
      expect(pre).not.toBeNull();
      expect(pre!.textContent).toBe('# hello world\n');
    });
    expect(readWorkspaceFile).toHaveBeenCalledWith('t-1', 'README.md');
  });

  it('renders a placeholder for binary files instead of the text body', async () => {
    listWorkspaceFiles.mockResolvedValueOnce({
      dir: '',
      entries: [{ name: 'blob.bin', type: 'file', size: 512 }],
    });
    readWorkspaceFile.mockResolvedValueOnce({
      path: 'blob.bin',
      size: 512,
      binary: true,
      truncated: false,
      text: null,
    });
    render(<TaskWorkspaceFiles taskId="t-1" />);
    await waitFor(() => expect(screen.getByText('blob.bin')).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByText('blob.bin'));
    });
    await waitFor(() => expect(screen.getByText(/Binary file/i)).toBeInTheDocument());
  });

  it('renders a placeholder when the file is too large (truncated)', async () => {
    listWorkspaceFiles.mockResolvedValueOnce({
      dir: '',
      entries: [{ name: 'huge.log', type: 'file', size: 5 * 1024 * 1024 }],
    });
    readWorkspaceFile.mockResolvedValueOnce({
      path: 'huge.log',
      size: 5 * 1024 * 1024,
      binary: false,
      truncated: true,
      text: null,
    });
    render(<TaskWorkspaceFiles taskId="t-1" />);
    await waitFor(() => expect(screen.getByText('huge.log')).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByText('huge.log'));
    });
    await waitFor(() => expect(screen.getByText(/too large to preview/i)).toBeInTheDocument());
  });

  it('surfaces list errors in the tree pane', async () => {
    listWorkspaceFiles.mockRejectedValueOnce(new Error('network down'));
    render(<TaskWorkspaceFiles taskId="t-1" />);
    await waitFor(() => expect(screen.getByText(/network down/)).toBeInTheDocument());
  });

  it('shows a calm message when workspace is not on the API host (workspaceReady: false)', async () => {
    listWorkspaceFiles.mockResolvedValueOnce({
      dir: '',
      entries: [],
      workspaceReady: false,
    });
    render(<TaskWorkspaceFiles taskId="t-1" />);
    await waitFor(() =>
      expect(screen.getByText(/not available on this server/i)).toBeInTheDocument(),
    );
  });
});
