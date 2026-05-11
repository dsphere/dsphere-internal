import React, { useEffect, useState } from 'react';
import { Quote } from '../../types';
import { Calendar } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { formatCurrency } from '../../utils/formatters';
import { api } from '../../services/api';
import CardListFooterPager from '../uicontrols/CardListFooterPager';

interface CustomerDetailQuotesProps {
  customerId: string;
  onViewQuote: (quote: Quote) => void;
}

const CustomerDetailQuotes: React.FC<CustomerDetailQuotesProps> = ({ customerId, onViewQuote }) => {
  const { t } = useLanguage();
  const safeT = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

  useEffect(() => {
    setPage(1);
  }, [customerId]);

  useEffect(() => {
    const loadQuotes = async () => {
      try {
        setLoading(true);
        const result = await api.getCustomerQuotesPage(customerId, page, limit);
        setQuotes(result?.data || []);
        setPagination(result?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
      } catch (error) {
        console.error('Failed to load customer quotes:', error);
        setQuotes([]);
        setPagination({ page: 1, limit: 20, total: 0, totalPages: 1 });
      } finally {
        setLoading(false);
      }
    };
    loadQuotes();
  }, [customerId, page, limit]);

  const getPayModeStyle = (mode?: string) => {
    if (mode === 'Annual') return 'bg-purple-100 text-purple-700';
    if (mode === 'OneTime') return 'bg-orange-100 text-orange-700';
    if (mode === 'Installment') return 'bg-teal-100 text-teal-700';
    return 'bg-gray-100 text-gray-700';
  };

  const getQuoteStatusLabel = (status: string) => {
    const normalized = String(status || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    const key = `quote.status.${normalized}`;
    const translated = t(key);
    return translated === key ? status : translated;
  };

  if (loading) {
    return (
      <div className="bg-white border border-gray-200 p-10 text-center text-gray-500">
        {t('common.loading')}
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 overflow-hidden">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
            <th className="px-6 py-4 font-medium">{t('table.quoteNumber')}</th>
            <th className="px-6 py-4 font-medium">{t('quote.table.companyTitle')}</th>
            <th className="px-6 py-4 font-medium">{t('table.status')}</th>
            <th className="px-6 py-4 font-medium">{t('table.issueDate')}</th>
            <th className="px-6 py-4 font-medium">{t('table.payMode')}</th>
            <th className="px-6 py-4 font-medium">{t('table.totalPrice')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {quotes.map((quote) => (
            <tr
              key={quote.id}
              className="hover:bg-blue-50/20 transition-colors cursor-pointer"
              onClick={() => onViewQuote(quote)}
            >
              <td className="px-6 py-4 font-mono text-sm text-gray-700">
                {quote.quoteNumber}
              </td>
              <td className="px-6 py-4">
                <div className="font-semibold text-gray-800 text-sm">{quote.title}</div>
                {quote.recipient === 'Agent' && (
                  <span className="text-[10px] text-gray-500">{t('quote.agentQuote')} ({quote.agentLevel})</span>
                )}
              </td>
              <td className="px-6 py-4">
                <span className={`px-2 py-0.5 rounded text-xs font-medium 
                    ${quote.status === 'Accepted' ? 'bg-green-100 text-green-700' :
                    quote.status === 'Sent' ? 'bg-blue-100 text-blue-700' :
                      quote.status === 'Rejected' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'}`}>
                  {getQuoteStatusLabel(quote.status)}
                </span>
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                <div className="flex items-center gap-2">
                  <Calendar size={14} className="text-gray-400" />
                  <span>{quote.issueDate}</span>
                </div>
              </td>
              <td className="px-6 py-4">
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${getPayModeStyle(quote.payMode)}`}>
                  {quote.payMode ? t(`order.form.payMode.${quote.payMode.toLowerCase()}`) : '-'}
                </span>
              </td>
              <td className="px-6 py-4 font-mono text-sm text-gray-800">
                ¥{formatCurrency(quote.totalAmount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {quotes.length === 0 && (
        <div className="p-12 text-center text-gray-500">
          {t('drawer.quotes.empty')}
        </div>
      )}
      {pagination.total > 0 && (
        <CardListFooterPager
          className="flex items-center justify-between px-6 py-3 border-t border-gray-200 bg-gray-50"
          totalItems={pagination.total}
          currentPage={pagination.page}
          pageSize={limit}
          leftSummary={
            <div className="text-xs text-gray-500">
              {safeT('common.page', 'Page')} {pagination.page} / {pagination.totalPages}
            </div>
          }
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setLimit(size);
            setPage(1);
          }}
          labels={{
            showing: safeT('common.showing', 'Showing'),
            to: safeT('common.to', 'to'),
            of: safeT('common.of', 'of'),
            results: safeT('common.results', 'results'),
            page: safeT('common.page', 'Page'),
            go: safeT('customerList.pagination.go', 'Go'),
          }}
        />
      )}
    </div>
  );
};

export default CustomerDetailQuotes;
