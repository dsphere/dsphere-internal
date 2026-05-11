import React from 'react';
import { Order } from '../../types';
import { ScrollText, Eye, FileText, Calendar, Download } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { formatCurrency } from '../../utils/formatters';
import { fetchAndDecryptFile, isEncryptedFile, revokeObjectURL, getFileName, getOssProxyUrl } from '../../utils/previewEncryptedFile';

interface CustomerDetailContractsProps {
  orders: Order[];
  onPreview: (url: string) => void;
}

const CustomerDetailContracts: React.FC<CustomerDetailContractsProps> = ({ orders, onPreview }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();

  // Filter orders that have a contract URL
  const contracts = orders.filter(o => o.contractUrl);

  const handleDownload = async (url: string) => {
    // Check for encrypted file
    if (isEncryptedFile(url)) {
      showNotification(t('customer.contract.decryptingDownload'), 'info');
      try {
        // Fetch and decrypt
        const blobUrl = await fetchAndDecryptFile(url);

        // Trigger Download
        const a = document.createElement('a');
        a.href = blobUrl;

        // Use helper to get clean filename
        let filename = getFileName(url) || t('customer.contract.defaultFilename');

        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        // Cleanup
        setTimeout(() => revokeObjectURL(blobUrl), 1000);
        showNotification(t('customer.contract.downloadStarted'), 'success');
      } catch (error) {
        console.error("Decryption download failed", error);
        showNotification(t('customer.contract.decryptDownloadFailed'), 'error');
      }
      return;
    }

    // Standard download
    const finalUrl = getOssProxyUrl(url);
    window.open(finalUrl, '_blank');
  };

  return (
    <div className="bg-white border border-gray-200 overflow-hidden">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
            <th className="px-6 py-4 font-medium">{t('table.project')}</th>
            <th className="px-6 py-4 font-medium">{t('table.orderType')}</th>
            <th className="px-6 py-4 font-medium">{t('table.dates')}</th>
            <th className="px-6 py-4 font-medium">{t('table.totalPrice')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {contracts.map(order => (
            <tr key={order.id} className="hover:bg-blue-50/20 transition-colors group">
              <td className="px-6 py-4">
                <div className="flex items-center gap-2">
                  <div className="bg-orange-50 p-1.5 rounded-lg text-orange-600">
                    <ScrollText size={16} />
                  </div>
                  <div>
                    <div className="font-semibold text-gray-800 text-sm">{order.projectName}</div>
                    <div className="text-xs text-gray-500">{t('detail.tab.contracts')}</div>
                  </div>
                </div>
              </td>
              <td className="px-6 py-4">
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200">
                  {t(`order.type.${String(order.orderType || 'New').toLowerCase()}`) || order.orderType || t('order.type.new')}
                </span>
              </td>
              <td className="px-6 py-4">
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  <Calendar size={14} className="text-gray-400" />
                  <span>{order.startDate} - {order.endDate}</span>
                </div>
              </td>
              <td className="px-6 py-4 font-mono text-sm text-gray-700 relative">
                ¥{formatCurrency(order.totalPrice)}

                {/* Hover Actions Overlay */}
                <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center gap-1 bg-white shadow-sm border border-gray-200 rounded-lg p-1 z-10">
                  <button
                    onClick={() => onPreview(order.contractUrl!)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Eye size={14} />
                    {t('order.action.preview')}
                  </button>
                  <div className="w-px h-4 bg-gray-200 mx-1"></div>
                  <button
                    onClick={() => handleDownload(order.contractUrl!)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Download size={14} />
                    {t('order.action.download')}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {contracts.length === 0 && (
        <div className="p-12 text-center text-gray-500 flex flex-col items-center justify-center">
          <FileText size={32} className="text-gray-300 mb-2" />
          <p>{t('customer.contract.empty')}</p>
        </div>
      )}
    </div>
  );
};

export default CustomerDetailContracts;
