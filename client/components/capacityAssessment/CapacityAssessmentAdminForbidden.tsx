import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

export type CapacityAssessmentAdminForbiddenProps = {
  /** When true, rendered inside {@link CapacityAssessmentPage} (compact layout). */
  embedded?: boolean;
};

/**
 * Shown when the user opens the rules tab without Capacity Rules or Settings API permission.
 */
const CapacityAssessmentAdminForbidden: React.FC<CapacityAssessmentAdminForbiddenProps> = ({ embedded = false }) => {
  const { t } = useLanguage();

  return (
    <div className={embedded ? '' : 'min-h-full bg-gray-50'}>
      <div
        className={
          embedded
            ? 'max-w-lg mx-auto py-2 flex flex-col items-center justify-center'
            : 'max-w-lg mx-auto p-6 flex flex-col items-center justify-center min-h-[50vh]'
        }
      >
        <div className="w-full bg-white border border-gray-200 rounded-lg p-8 shadow-sm text-center space-y-4">
          <ShieldAlert className="mx-auto text-amber-600 shrink-0" size={40} strokeWidth={1.5} aria-hidden />
          <h1 className="text-xl font-semibold text-gray-800">{t('capacityAssessment.admin.forbiddenTitle')}</h1>
          <p className="text-sm text-gray-600 leading-relaxed">{t('capacityAssessment.admin.forbiddenBody')}</p>
          <div className="pt-2">
            <Link
              to="/capacity-assessment"
              className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
            >
              {t('capacityAssessment.admin.forbiddenBackLink')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CapacityAssessmentAdminForbidden;
