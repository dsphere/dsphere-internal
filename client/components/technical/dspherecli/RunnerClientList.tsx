import React from 'react';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import type { MemberSimpleDirectoryMember, QARunnerClientConfig } from '../../../types';
import { resolvePrivateOssPreviewUrl } from '../../uicontrols/PrivateOssFilePreview';
import TechnicalMemberAvatar from '../TechnicalMemberAvatar';

interface RunnerClientListProps {
  t: (key: string) => string;
  userId?: string | number | null;
  loading: boolean;
  rows: QARunnerClientConfig[];
  downloadingId: string | null;
  memberMap: Map<string, MemberSimpleDirectoryMember>;
  getSystemLabel: (value?: string) => string;
  onEdit: (item: QARunnerClientConfig) => void;
  onPreview: (file: { url: string; name: string; type: string }) => void;
  onDownload: (item: QARunnerClientConfig) => Promise<void> | void;
  formatDateTime: (value?: string) => string;
  formatFileSizeMb: (bytes?: number | null) => string;
}

const RunnerClientList: React.FC<RunnerClientListProps> = ({
  t,
  userId,
  loading,
  rows,
  downloadingId,
  memberMap,
  getSystemLabel,
  onEdit,
  onPreview,
  onDownload,
  formatDateTime,
  formatFileSizeMb,
}) => {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.table.systemType') || 'System Type'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.table.runnerFile') || 'Runner File'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.table.updateDate') || 'Update Date'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.table.updateMember') || 'Update Member'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.table.sizeMb') || 'Size (MB)'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {loading ? (
            <tr>
              <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                <span className="inline-flex items-center gap-2">
                  <Loader2 size={16} className="animate-spin" />
                  {t('common.loading') || 'Loading...'}
                </span>
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                {t('technical.dspherecli.empty') || 'No runner clients yet.'}
              </td>
            </tr>
          ) : rows.map((item) => {
            const updatedById = String(item.updatedBy || '').trim();
            const member = updatedById ? memberMap.get(updatedById) : undefined;
            const memberName = String(item.updatedByName || member?.name || item.updatedBy || '-');
            const previewUrl = resolvePrivateOssPreviewUrl(
              { filePath: item.runnerFilePath, fileUrl: item.runnerFileUrl },
              String(userId || '')
            );
            return (
              <tr
                key={item.id}
                className="group hover:bg-indigo-50/30 transition-colors cursor-pointer"
                onClick={() => onEdit(item)}
              >
                <td className="px-6 py-4 text-sm text-gray-800">
                  {getSystemLabel(item.systemType)}
                </td>
                <td className="px-6 py-4 text-sm text-gray-700 relative pr-36">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-gray-300 rounded hover:bg-gray-50"
                    onMouseDown={(event) => {
                      event.stopPropagation();
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (!previewUrl) return;
                      onPreview({
                        url: previewUrl,
                        name: item.runnerFileName || 'runner-file',
                        type: ''
                      });
                    }}
                  >
                    <ExternalLink size={13} />
                    {item.runnerFileName || '-'}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingId === String(item.id)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 disabled:opacity-60 shadow-sm"
                    onMouseDown={(event) => {
                      event.stopPropagation();
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      void onDownload(item);
                    }}
                  >
                    {downloadingId === String(item.id) ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                    {t('technical.dspherecli.download') || 'Download'}
                  </button>
                </td>
                <td className="px-6 py-4 text-sm text-gray-500">{formatDateTime(item.updatedAt || item.createdAt || '')}</td>
                <td className="px-6 py-4">
                  <TechnicalMemberAvatar
                    name={memberName}
                    avatarUrl={member?.avatarUrl}
                    textClassName="text-sm text-gray-700"
                  />
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatFileSizeMb(item.fileSizeBytes)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default RunnerClientList;
