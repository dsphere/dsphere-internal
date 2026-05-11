
import React, { useState, useEffect } from 'react';
import { Quote } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { FileText, Calendar, Download, User, Loader2 } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

interface CustomerDrawerQuotesProps {
  customerId?: string;
}

const CustomerDrawerQuotes: React.FC<CustomerDrawerQuotesProps> = ({ customerId }) => {
  const { t } = useLanguage();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    if (customerId) {
      loadQuotes();
    }
  }, [customerId]);

  const loadQuotes = async () => {
    setLoading(true);
    try {
      const customerQuotes = await api.getQuotes(customerId);
      // Sort by date desc
      customerQuotes.sort((a, b) => new Date(b.issueDate).getTime() - new Date(a.issueDate).getTime());
      setQuotes(customerQuotes);
    } catch (e) {
      console.error(t('customer.log.loadQuotesFailed'), e);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (quote: Quote) => {
      setDownloadingId(quote.id);
      try {
          await api.downloadQuotePdf(quote.id);
      } catch (e) {
          console.error(t('customer.log.downloadQuotePdfFailed'), e);
      } finally {
          setDownloadingId(null);
      }
  };

  const getStatusColor = (status: string) => {
      switch(status) {
          case 'Accepted': return 'bg-green-100 text-green-700 border-green-200';
          case 'Sent': return 'bg-blue-100 text-blue-700 border-blue-200';
          case 'Rejected': return 'bg-red-100 text-red-700 border-red-200';
          default: return 'bg-gray-100 text-gray-700 border-gray-200';
      }
  };

  const getQuoteStatusLabel = (status: string) => {
      const normalized = String(status || '').toLowerCase();
      return t(`quote.status.${normalized}`) || status;
  };

  if (loading) {
    return <div className="p-6 text-center text-gray-400">{t('common.loading')}</div>;
  }

  if (quotes.length === 0) {
    return (
      <div className="p-10 text-center flex flex-col items-center justify-center text-gray-400">
        <FileText size={32} className="mb-2 opacity-50" />
        <p>{t('drawer.quotes.empty')}</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      {quotes.map((quote) => (
        <div key={quote.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow group">
          <div className="flex justify-between items-start mb-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h4 className="font-bold text-gray-800 font-mono">{quote.quoteNumber}</h4>
                <span className={`text-[10px] px-2 py-0.5 rounded-full border ${getStatusColor(quote.status)} uppercase font-semibold`}>
                  {getQuoteStatusLabel(quote.status)}
                </span>
              </div>
              <p className="text-sm text-gray-600 font-medium">{quote.title}</p>
              <div className="flex items-center gap-3 text-xs text-gray-500 mt-2">
                <div className="flex items-center gap-1">
                    <Calendar size={12} />
                    <span>{quote.issueDate}</span>
                </div>
                {quote.validUntil && (
                    <span className="text-gray-400">{t('quote.validUntil')} {quote.validUntil}</span>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="flex items-center justify-end gap-0.5 text-gray-800 font-bold font-mono text-lg">
                <span>¥{formatCurrency(quote.totalAmount)}</span>
              </div>
              <div className="text-xs text-gray-500 flex items-center justify-end gap-1 mt-1">
                <User size={12} />
                {quote.recipient === 'Agent' ? t('quote.form.recipient.agent') : t('quote.form.recipient.customer')} {quote.recipient === 'Agent' ? `(${quote.agentLevel})` : ''}
              </div>
            </div>
          </div>
          
          <div className="pt-3 border-t border-gray-100 flex justify-between items-center">
              <div className="text-xs text-gray-400">
                  {t('quote.itemsIncluded').replace('{count}', String(quote.items?.length || 0))}
              </div>
              <button 
                onClick={(e) => { e.stopPropagation(); handleDownload(quote); }}
                disabled={downloadingId === quote.id}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white text-gray-700 border border-gray-200 rounded hover:bg-gray-50 hover:border-gray-300 transition-colors shadow-sm"
              >
                {downloadingId === quote.id ? <Loader2 size={12} className="animate-spin"/> : <Download size={12} />}
                {t('quote.downloadPdf')}
              </button>
          </div>
        </div>
      ))}
    </div>
  );
};

export default CustomerDrawerQuotes;
