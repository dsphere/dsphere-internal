import { useEffect, useState } from 'react';
import { Award, ExternalLink } from 'lucide-react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';
import StatusBadge from '../../uicontrols/StatusBadge';

interface LicenseItem {
  id: number;
  contractNo?: string;
  contract_no?: string;
  customerName?: string;
  customer_name?: string;
  status?: string;
  validFrom?: string;
  valid_from?: string;
  validUntil?: string;
  valid_until?: string;
  maxUsers?: number;
  max_users?: number;
}

export default function ProjectLicenseTab({ projectId }: { projectId: number }) {
  const [licenses, setLicenses] = useState<LicenseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  useEffect(() => {
    loadLicenses();
  }, [projectId, selectedProductLineId]);

  async function loadLicenses() {
    setLoading(true);
    try {
      const data = await deliveryCenterApi.getLicenses(projectId, selectedProductLineId);
      setLicenses(Array.isArray(data) ? data : []);
    } catch {
      setLicenses([]);
    } finally {
      setLoading(false);
    }
  }

  const getLicenseStatus = (license: LicenseItem): string => {
    const validUntil = license.validUntil || license.valid_until;
    const validFrom = license.validFrom || license.valid_from;
    if (!validFrom || !validUntil) return 'Expired';
    const today = new Date();
    const start = new Date(validFrom);
    const end = new Date(validUntil);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'Expired';
    if (today < start) return 'Pending';
    if (today > end) return 'Expired';
    const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
    if (end <= thirtyDaysFromNow) return 'Expiring';
    return 'Active';
  };

  const mapStatusToBadge = (status: string) => {
    if (status === 'Active') return 'Completed';
    if (status === 'Expiring') return 'InProgress';
    if (status === 'Pending') return 'NotStarted';
    return 'Canceled';
  };

  if (loading) return <div className="text-gray-500">{t('deliveryCenter.loading')}</div>;

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <Award size={18} className="text-indigo-500" />
        <div className="font-semibold">{t('deliveryCenter.projectLicense.title')}</div>
      </div>

      {licenses.length === 0 ? (
        <div className="text-gray-400 py-8 text-center">{t('deliveryCenter.projectLicense.noLicenses')}</div>
      ) : (
        <div className="space-y-3">
          {licenses.map(license => {
            const status = getLicenseStatus(license);
            return (
              <div key={license.id} className="bg-white rounded-lg border border-gray-200 p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="font-medium text-gray-800">
                    {license.contractNo || license.contract_no || `License #${license.id}`}
                  </div>
                  <StatusBadge status={mapStatusToBadge(status)} />
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-gray-400">{t('deliveryCenter.license.customer')}</div>
                    <div className="text-gray-700">{license.customerName || license.customer_name || '-'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-400">{t('deliveryCenter.license.effectiveDate')}</div>
                    <div className="text-gray-700">{license.validFrom || license.valid_from || '-'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-400">{t('deliveryCenter.license.expiryDate')}</div>
                    <div className="text-gray-700">{license.validUntil || license.valid_until || '-'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-400">{t('deliveryCenter.license.maxUsers')}</div>
                    <div className="text-gray-700">{license.maxUsers ?? license.max_users ?? '-'}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
