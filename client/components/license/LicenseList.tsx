import React from 'react';
import { Download, Award, Copy, Trash2, Clock } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import StatusBadge from '../uicontrols/StatusBadge';

export interface LicenseListItem {
  id: string;
  customerName: string;
  resourceVersion: string;
  resourceVersionId?: string;
  type: string;
  validFrom: string;
  validUntil: string;
  status: string;
  maxUsers: number;
  maxOrgs: number;
  configJson?: any;
  licenseKey?: string;
}

interface LicenseListProps {
  licenses: LicenseListItem[];
  onRowClick?: (license: LicenseListItem) => void;
  onExtend?: (license: LicenseListItem) => void;
  onCopy?: (license: LicenseListItem) => void;
  onDelete?: (license: LicenseListItem) => void;
  onDownload?: (license: LicenseListItem) => void;
}

const LicenseList: React.FC<LicenseListProps> = ({
  licenses,
  onRowClick,
  onExtend,
  onCopy,
  onDelete,
  onDownload,
}) => {
  const { t } = useLanguage();

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'Production':
        return t('license.list.type.production');
      case 'Trial':
        return t('license.list.type.trial');
      case 'Development':
        return t('license.list.type.development');
      default:
        return type;
    }
  };

  const getLicenseStatus = (license: LicenseListItem): 'Completed' | 'Canceled' => {
    if (!license.validFrom || !license.validUntil) {
      return 'Canceled';
    }
    const today = new Date();
    const start = new Date(license.validFrom);
    const end = new Date(license.validUntil);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return 'Canceled';
    }
    if (today >= start && today <= end) {
      return 'Completed';
    }
    return 'Canceled';
  };

  return (
    <div className="h-full min-h-[520px] flex flex-col">
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
              <th className="px-6 py-4 font-medium">{t('license.list.header.customer')}</th>
              <th className="px-6 py-4 font-medium">{t('license.list.header.resourceVersion')}</th>
              <th className="px-6 py-4 font-medium">{t('license.list.header.type')}</th>
              <th className="px-6 py-4 font-medium">{t('license.list.header.validity')}</th>
              <th className="px-6 py-4 font-medium">{t('license.list.header.quota')}</th>
              <th className="px-6 py-4 font-medium">{t('license.list.header.status')}</th>
              <th className="px-6 py-4 font-medium text-right">{t('license.list.header.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {licenses.map((license) => (
              <tr
                key={license.id}
                className="h-[72px] hover:bg-blue-50/30 transition-colors group cursor-pointer relative"
                onClick={() => onRowClick?.(license)}
              >
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Award size={18} className="text-purple-500" />
                    <span className="font-medium text-gray-900">{license.customerName}</span>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  <span className="inline-flex px-2 py-0.5 bg-gray-100 rounded border border-gray-200 text-xs font-medium">{license.resourceVersion}</span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{getTypeLabel(license.type)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {license.validFrom} ~ {license.validUntil}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {license.maxUsers} / {license.maxOrgs}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <StatusBadge status={getLicenseStatus(license)} />
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium"
                      title={t('license.list.action.extend')}
                      onClick={(e) => {
                        e.stopPropagation();
                        onExtend?.(license);
                      }}
                    >
                      <Clock size={12} />
                      {t('license.list.action.extend')}
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-gray-200 bg-gray-50 text-gray-700 text-xs font-medium"
                      title={t('license.list.action.copy')}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopy?.(license);
                      }}
                    >
                      <Copy size={12} />
                      {t('license.list.action.copy')}
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-medium"
                      title={t('license.list.action.delete')}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete?.(license);
                      }}
                    >
                      <Trash2 size={12} />
                      {t('license.list.action.delete')}
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium"
                      title={t('license.list.action.download')}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDownload?.(license);
                      }}
                    >
                      <Download size={12} />
                      {t('license.list.action.download')}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default LicenseList;
