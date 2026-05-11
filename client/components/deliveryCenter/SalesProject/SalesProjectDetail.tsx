import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import StandardSubPage from '../../uicontrols/StandardSubPage';
import DeliveryProcessTabs from '../DeliveryProcess/DeliveryProcessTabs';
import { useLanguage } from '../../../contexts/useLanguage';

export default function SalesProjectDetail() {
  const { projectId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useLanguage();

  const handleBack = () => {
    const productLineId = searchParams.get('productLineId');
    navigate(`/delivery-center?tab=customers${productLineId ? `&productLineId=${productLineId}` : ''}`);
  };

  return (
    <StandardSubPage
      title={t('deliveryCenter.deliveryProcess.title')}
      onBack={handleBack}
    >
      <DeliveryProcessTabs projectId={Number(projectId)} />
    </StandardSubPage>
  );
}
