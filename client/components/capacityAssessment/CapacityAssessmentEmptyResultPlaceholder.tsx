import React from 'react';
import { ClipboardList } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

const CapacityAssessmentEmptyResultPlaceholder: React.FC = () => {
  const { t } = useLanguage();

  return (
    <div
      className="rounded-xl border border-dashed border-gray-300 bg-gradient-to-b from-gray-50 to-white p-10 text-center"
      role="region"
      aria-label={t('capacityAssessment.emptyResultTitle')}
    >
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-gray-200 bg-white">
        <ClipboardList className="text-gray-400" size={28} aria-hidden />
      </div>
      <p className="text-sm font-semibold text-gray-800">{t('capacityAssessment.emptyResultTitle')}</p>
      <p className="mt-1 text-xs text-gray-500 max-w-md mx-auto">{t('capacityAssessment.emptyResultHint')}</p>
    </div>
  );
};

export default CapacityAssessmentEmptyResultPlaceholder;
