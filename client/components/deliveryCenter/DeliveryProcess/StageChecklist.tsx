import React, { useState } from 'react';
import { CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { StageChecklistItem } from '../api/deliveryProcessApi';
import { useLanguage } from '../../../contexts/useLanguage';

export interface StageChecklistProps {
  items: StageChecklistItem[];
  readOnly?: boolean;
  onUpdate: (items: StageChecklistItem[]) => Promise<void>;
}

export const StageChecklist: React.FC<StageChecklistProps> = ({
  items,
  readOnly = false,
  onUpdate,
}) => {
  const { t } = useLanguage();
  const [newItemText, setNewItemText] = useState('');

  const handleToggle = async (id: number) => {
    const updated = items.map((item) =>
      item.id === id ? { ...item, completed: !item.completed } : item
    );
    await onUpdate(updated);
  };

  const handleDelete = async (id: number) => {
    const updated = items.filter((item) => item.id !== id);
    await onUpdate(updated);
  };

  const handleAdd = async () => {
    if (!newItemText.trim()) return;
    const maxId = items.length > 0 ? Math.max(...items.map((i) => i.id)) : 0;
    const updated = [
      ...items,
      { id: maxId + 1, text: newItemText.trim(), completed: false },
    ];
    await onUpdate(updated);
    setNewItemText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleAdd();
    }
  };

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
        <span className="text-sm font-medium text-gray-700">
          {t('deliveryCenter.deliveryProcess.checklist')}
        </span>
      </div>
      <div className="p-4 space-y-2">
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 group">
            <button
              onClick={() => handleToggle(item.id)}
              disabled={readOnly}
              className={`flex-shrink-0 ${readOnly ? 'cursor-default' : 'cursor-pointer hover:opacity-70'}`}
            >
              {item.completed ? (
                <CheckCircle2 size={18} className="text-green-600" />
              ) : (
                <Circle size={18} className="text-gray-400" />
              )}
            </button>
            <span className={`flex-1 text-sm ${item.completed ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
              {item.text}
            </span>
            {!readOnly && (
              <button
                onClick={() => handleDelete(item.id)}
                className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-600 transition-opacity"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
        {!readOnly && (
          <div className="flex items-center gap-2 pt-2">
            <input
              type="text"
              value={newItemText}
              onChange={(e) => setNewItemText(e.target.value)}
              onKeyDown={handleKeyDown}
              className="flex-1 px-3 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={t('deliveryCenter.deliveryProcess.addCondition')}
            />
            <button
              onClick={handleAdd}
              disabled={!newItemText.trim()}
              className="flex items-center gap-1 px-3 py-1.5 bg-gray-100 text-gray-700 text-sm rounded hover:bg-gray-200 disabled:opacity-50"
            >
              <Plus size={14} />
              {t('deliveryCenter.deliveryProcess.add')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
