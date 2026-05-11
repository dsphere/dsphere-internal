import React from 'react';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import type { DSphereBrowserExtensionConfig, MemberSimpleDirectoryMember } from '../../../types';
import TechnicalMemberAvatar from '../TechnicalMemberAvatar';

interface BrowserExtensionListProps {
  t: (key: string) => string;
  loading: boolean;
  rows: DSphereBrowserExtensionConfig[];
  downloadingId: string | null;
  memberMap: Map<string, MemberSimpleDirectoryMember>;
  onEdit: (item: DSphereBrowserExtensionConfig) => void;
  onDownload: (item: DSphereBrowserExtensionConfig) => Promise<void> | void;
  getBrowserLabel: (value?: string) => string;
  formatDateTime: (value?: string) => string;
  formatFileSizeMb: (bytes?: number | null) => string;
}

const BrowserExtensionList: React.FC<BrowserExtensionListProps> = ({
  t,
  loading,
  rows,
  downloadingId,
  memberMap,
  onEdit,
  onDownload,
  getBrowserLabel,
  formatDateTime,
  formatFileSizeMb,
}) => {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.browserExtension.table.browser') || 'Browser'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.browserExtension.table.version') || 'Version'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.browserExtension.table.size') || 'File Size'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.browserExtension.table.updatedBy') || 'Updated By'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.browserExtension.table.updatedAt') || 'Update Date'}</th>
            <th className="px-6 py-4 font-medium">{t('technical.dspherecli.browserExtension.table.fileName') || 'File Name'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {loading ? (
            <tr>
              <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                <span className="inline-flex items-center gap-2">
                  <Loader2 size={16} className="animate-spin" />
                  {t('common.loading') || 'Loading...'}
                </span>
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                {t('technical.dspherecli.browserExtension.empty') || 'No browser extension packages yet.'}
              </td>
            </tr>
          ) : rows.map((item) => {
            const updatedById = String(item.updatedBy || '').trim();
            const member = updatedById ? memberMap.get(updatedById) : undefined;
            const memberName = String(item.updatedByName || member?.name || item.updatedBy || '-');
            return (
              <tr
                key={item.id}
                className="group hover:bg-indigo-50/30 transition-colors cursor-pointer"
                onClick={() => onEdit(item)}
              >
                <td className="px-6 py-4 text-sm text-gray-800">{getBrowserLabel(item.browser)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.version || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatFileSizeMb(item.fileSizeBytes)}</td>
                <td className="px-6 py-4">
                  <TechnicalMemberAvatar
                    name={memberName}
                    avatarUrl={item.updatedByAvatarUrl || member?.avatarUrl}
                    textClassName="text-sm text-gray-700"
                  />
                </td>
                <td className="px-6 py-4 text-sm text-gray-500">{formatDateTime(item.updatedAt || item.createdAt || '')}</td>
                <td className="px-6 py-4 text-sm text-gray-700 relative pr-36">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-gray-300 rounded bg-white">
                    <ExternalLink size={13} />
                    {item.fileName || '-'}
                  </span>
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default BrowserExtensionList;
