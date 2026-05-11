
import React from 'react';
import { Copy, Briefcase, Zap, Database } from 'lucide-react';
import { ProductFeature, ProductLine } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { useLanguage } from '../../contexts/useLanguage';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';

interface QuoteSettingsListProps {
  features: ProductFeature[];
  loading: boolean;
  onRowClick: (feature: ProductFeature) => void;
  onCopy: (feature: ProductFeature) => void;
  productLineMap?: Record<string, { name: string; logoUrl?: string }>;
  emptyMessage?: string;
}

const formatUnitCategory = (raw?: string): string => {
  if (!raw) return 'Product User';
  return raw.replace(/_/g, ' ');
};

const QuoteSettingsList: React.FC<QuoteSettingsListProps> = ({
  features,
  loading,
  onRowClick,
  onCopy,
  productLineMap = {},
  emptyMessage
}) => {
  const { language, t } = useLanguage();

  const getUnitSuffix = (category?: string) => {
    const cat = category || 'Product User';
    if (language === 'zh') {
      switch (cat) {
        case 'Storage Capacity': return '每G每用户每年';
        case 'Bandwidth': return '每M每年';
        case 'Product User':
        default: return '每用户每年';
      }
    }
    switch (cat) {
      case 'Storage Capacity': return '/ GB / User / Year';
      case 'Bandwidth': return '/ Mbps / Year';
      case 'Product User':
      default: return '/ User / Year';
    }
  };

  const colSpan = 7;

  return (
    <table className={STANDARD_CARD_LIST_STYLES.listTable}>
      <thead>
        <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
          <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap w-[364px]`}>{t('feature.list.col.name')}</th>
          <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap text-center w-[90px]`}>{t('feature.list.col.optional')}</th>
          <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap w-[182px]`}>{t('feature.list.col.productLine')}</th>
          <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap w-[130px]`}>{t('feature.list.col.deployment')}</th>
          <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap w-[130px]`}>{t('feature.list.col.unitType')}</th>
          <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap text-center w-[80px]`}>{t('feature.list.col.minUnit')}</th>
          <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap text-right`}>{t('feature.list.col.price')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-100">
        {loading ? (
          <tr><td colSpan={colSpan} className="px-6 py-8 text-center text-gray-400">{t('quote.settings.loading')}</td></tr>
        ) : features.length === 0 ? (
          <tr><td colSpan={colSpan} className="px-6 py-8 text-center text-gray-400">{emptyMessage || t('quote.settings.noModules')}</td></tr>
        ) : (
          features.map(feature => (
            <tr
              key={feature.id}
              className={STANDARD_CARD_LIST_STYLES.listRow}
              onClick={() => onRowClick(feature)}
            >
              <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                <div className="font-semibold text-gray-800">{feature.name}</div>
                <div className="text-xs text-gray-500 truncate max-w-sm">{feature.description || '-'}</div>
                <div className="mt-1">
                  {feature.category === 'Service' ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-purple-50 text-purple-700 border-purple-100">
                      <Briefcase size={8} /> {feature.category}
                    </span>
                  ) : feature.category === 'Storage' ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-orange-50 text-orange-700 border-orange-100">
                      <Database size={8} /> {feature.category}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-blue-50 text-blue-700 border-blue-100">
                      <Zap size={8} /> {feature.category}
                    </span>
                  )}
                </div>
              </td>
              <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-center`}>
                {feature.isOptional ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                    {t('quote.settings.yes')}
                  </span>
                ) : (
                  <span className="text-gray-400 text-xs">-</span>
                )}
              </td>
              <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700`}>
                {feature.productLineId && productLineMap[feature.productLineId] ? (
                  <div className="flex items-center gap-2">
                    {productLineMap[feature.productLineId].logoUrl ? (
                      <img
                        src={productLineMap[feature.productLineId].logoUrl}
                        alt=""
                        className="w-5 h-5 rounded object-contain flex-shrink-0"
                      />
                    ) : null}
                    <span className="truncate">{productLineMap[feature.productLineId].name}</span>
                  </div>
                ) : (
                  <span className="text-gray-400 text-xs">-</span>
                )}
              </td>
              <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                <div className="flex flex-wrap gap-1">
                  {(feature.deploymentTypes || []).map(dt => (
                    <span key={dt} className="text-[10px] px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded text-gray-600">
                      {dt}
                    </span>
                  ))}
                  {(!feature.deploymentTypes || feature.deploymentTypes.length === 0) && (
                    <span className="text-xs text-gray-400">-</span>
                  )}
                </div>
              </td>
              <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-xs text-gray-600`}>
                {formatUnitCategory(feature.unitCategory)}
              </td>
              <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-center text-sm text-gray-700`}>
                {feature.minUnitLimit ?? 1}
              </td>
              <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right font-mono text-gray-700 relative`}>
                <span className="font-bold text-gray-800">¥{formatCurrency(feature.priceDsphere)}</span>
                <span className="text-xs text-gray-400 ml-1 scale-90 inline-block origin-left">
                  {getUnitSuffix(feature.unitCategory)}
                </span>

                <div className="absolute inset-y-0 right-0 pr-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-white via-white to-transparent pl-12 z-10 pointer-events-none group-hover:pointer-events-auto">
                  <button
                    onClick={(e) => { e.stopPropagation(); onCopy(feature); }}
                    className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-green-600 bg-green-50 hover:bg-green-100 border border-green-200`}
                    title={t('quote.settings.copy')}
                  >
                    <Copy size={14} />
                  </button>
                </div>
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
};

export default QuoteSettingsList;
