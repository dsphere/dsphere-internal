import { useLanguage } from '../../../contexts/useLanguage';

interface PendingItem {
  id: number;
  type: 'checklist' | 'license';
  title: string;
  customer?: string;
  dueDate?: string;
}

export default function TodoList({ items }: { items: PendingItem[] }) {
  const { t } = useLanguage();

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="font-semibold mb-3">{t('deliveryCenter.dashboard.pendingItems')}</div>
      {items.length === 0 && <div className="text-gray-400 text-sm">{t('deliveryCenter.dashboard.noPendingItems')}</div>}
      {items.map(item => (
        <div key={item.id} className="flex items-center py-2 border-b border-gray-100 last:border-b-0">
          <span className={`w-2 h-2 rounded-full mr-3 ${item.type === 'license' ? 'bg-amber-500' : 'bg-red-500'}`} />
          <div className="flex-1 min-w-0">
            <div className="text-sm text-gray-800 truncate">{item.title}</div>
            {item.customer && <div className="text-xs text-gray-400">{item.customer}</div>}
          </div>
          {item.dueDate && <div className="text-xs text-amber-600 ml-2">{item.dueDate}</div>}
        </div>
      ))}
    </div>
  );
}
