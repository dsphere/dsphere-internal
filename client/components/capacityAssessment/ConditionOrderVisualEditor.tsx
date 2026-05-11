import React, { useCallback, useId, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, Trash2 } from 'lucide-react';
import { PlainTextInput, UiButton } from '@/components/uicontrols';
import { useLanguage } from '../../contexts/useLanguage';
import type { ConditionBranchCatalogItem } from './useCapacityResourceCatalogs';

export type ConditionOrderVisualEditorProps = {
  codes: string[];
  onCodesChange: (codes: string[]) => void;
  branchCatalog: ConditionBranchCatalogItem[];
  catalogLoading: boolean;
};

function reorder(list: string[], fromIndex: number, toIndex: number): string[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length) {
    return list;
  }
  const next = [...list];
  const [removed] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, removed);
  return next;
}

function labelForCode(code: string, catalog: ConditionBranchCatalogItem[]): string {
  const row = catalog.find((b) => b.code === code);
  return row ? row.label : code;
}

const ROW_CLASS =
  'flex items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-2 py-2 text-sm';

/**
 * Drag-and-drop + up/down ordering for template `condition_order` (linear branch codes).
 */
const ConditionOrderVisualEditor: React.FC<ConditionOrderVisualEditorProps> = ({
  codes,
  onCodesChange,
  branchCatalog,
  catalogLoading,
}) => {
  const { t } = useLanguage();
  const addSelectId = useId();
  const customInputId = useId();
  const [customCode, setCustomCode] = useState('');
  const [dragOver, setDragOver] = useState<number | null>(null);

  const availableFromCatalog = useMemo(
    () => branchCatalog.filter((b) => !codes.includes(b.code)),
    [branchCatalog, codes],
  );

  const appendCode = useCallback(
    (raw: string) => {
      const c = raw.trim();
      if (!c || codes.includes(c)) return;
      onCodesChange([...codes, c]);
    },
    [codes, onCodesChange],
  );

  const move = useCallback(
    (from: number, to: number) => {
      onCodesChange(reorder(codes, from, to));
    },
    [codes, onCodesChange],
  );

  const removeAt = useCallback(
    (i: number) => {
      onCodesChange(codes.filter((_, j) => j !== i));
    },
    [codes, onCodesChange],
  );

  const onDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const onDragEnd = () => {
    setDragOver(null);
  };

  const onDragOverRow = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOver(index);
  };

  const onDropOnRow = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    const fromStr = e.dataTransfer.getData('text/plain');
    const from = fromStr !== '' ? Number(fromStr) : NaN;
    if (Number.isNaN(from)) {
      setDragOver(null);
      return;
    }
    if (from !== dropIndex) {
      onCodesChange(reorder(codes, from, dropIndex));
    }
    setDragOver(null);
  };

  const onAddFromSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const v = e.target.value.trim();
    e.target.value = '';
    if (v) appendCode(v);
  };

  const onAddCustom = () => {
    appendCode(customCode);
    setCustomCode('');
  };

  const catalogCodes = new Set(branchCatalog.map((b) => b.code));

  const addFromCatalogOptions = useMemo(
    () =>
      availableFromCatalog.map((b) => ({
        value: b.code,
        label: b.label,
        meta: b.code,
      })),
    [availableFromCatalog],
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">{t('capacityAssessment.admin.templateConditionOrderVisualHint')}</p>

      {catalogLoading ? (
        <p className="text-xs text-gray-500">{t('capacityAssessment.admin.templateConditionOrderCatalogLoading')}</p>
      ) : null}

      {codes.length === 0 ? (
        <p className="text-sm text-gray-600 rounded-md border border-dashed border-gray-200 bg-gray-50 px-3 py-4 text-center">
          {t('capacityAssessment.admin.templateConditionOrderEmpty')}
        </p>
      ) : (
        <ul className="space-y-2" role="list">
          {codes.map((code, index) => {
            const title = labelForCode(code, branchCatalog);
            const unknown = !catalogCodes.has(code);
            return (
              <li
                key={`${code}-${index}`}
                className={`${ROW_CLASS} ${dragOver === index ? 'ring-2 ring-blue-400 border-blue-300' : ''}`}
                onDragOver={(e) => onDragOverRow(e, index)}
                onDrop={(e) => onDropOnRow(e, index)}
                onDragLeave={() => setDragOver((d) => (d === index ? null : d))}
              >
                <div
                  role="button"
                  tabIndex={0}
                  draggable
                  onDragStart={(e) => onDragStart(e, index)}
                  onDragEnd={onDragEnd}
                  className="cursor-grab touch-none p-1 text-gray-400 hover:text-gray-700 active:cursor-grabbing rounded shrink-0"
                  aria-label={t('capacityAssessment.admin.templateConditionOrderDragHandle')}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' && index > 0) {
                      e.preventDefault();
                      move(index, index - 1);
                    } else if (e.key === 'ArrowDown' && index < codes.length - 1) {
                      e.preventDefault();
                      move(index, index + 1);
                    }
                  }}
                >
                  <GripVertical size={18} aria-hidden />
                </div>
                <span className="text-xs font-medium text-gray-400 w-6 shrink-0 tabular-nums">{index + 1}.</span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-gray-800 truncate">{title}</div>
                  <div className="text-xs text-gray-500 font-mono truncate">{code}</div>
                  {unknown ? (
                    <div className="text-xs text-amber-700 mt-0.5">{t('capacityAssessment.admin.templateConditionOrderUnknownCode')}</div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <UiButton
                    type="button"
                    className="p-1.5 rounded text-gray-500 hover:bg-white hover:text-gray-800 disabled:opacity-30"
                    disabled={index === 0}
                    onClick={() => move(index, index - 1)}
                    aria-label={t('capacityAssessment.admin.templateConditionOrderMoveUp')}
                  >
                    <ChevronUp size={18} />
                  </UiButton>
                  <UiButton
                    type="button"
                    className="p-1.5 rounded text-gray-500 hover:bg-white hover:text-gray-800 disabled:opacity-30"
                    disabled={index >= codes.length - 1}
                    onClick={() => move(index, index + 1)}
                    aria-label={t('capacityAssessment.admin.templateConditionOrderMoveDown')}
                  >
                    <ChevronDown size={18} />
                  </UiButton>
                  <UiButton
                    type="button"
                    className="p-1.5 rounded text-gray-500 hover:bg-red-50 hover:text-red-700"
                    onClick={() => removeAt(index)}
                    aria-label={t('capacityAssessment.admin.templateConditionOrderRemove')}
                  >
                    <Trash2 size={18} />
                  </UiButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor={addSelectId}>
            {t('capacityAssessment.admin.templateConditionOrderAddFromCatalog')}
          </label>
          {/* eslint-disable-next-line no-restricted-syntax -- single-select from catalog only; no uicontrol native select */}
          <select
            id={addSelectId}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            defaultValue=""
            onChange={onAddFromSelect}
            disabled={catalogLoading || availableFromCatalog.length === 0}
          >
            <option value="">{t('capacityAssessment.admin.templateConditionOrderAddPlaceholder')}</option>
            {availableFromCatalog.map((b) => (
              <option key={b.code} value={b.code}>
                {b.label} ({b.code})
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-1 min-w-0 gap-2 items-end">
          <div className="min-w-0 flex-1">
            <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor={customInputId}>
              {t('capacityAssessment.admin.templateConditionOrderAddCustom')}
            </label>
            <PlainTextInput
              id={customInputId}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={customCode}
              onChange={(e) => setCustomCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onAddCustom();
                }
              }}
              placeholder={t('capacityAssessment.admin.templateConditionOrderAddCustomPlaceholder')}
              autoComplete="off"
              name="capacityTemplateConditionOrderCustom"
            />
          </div>
          <UiButton
            type="button"
            className="shrink-0 px-3 py-2 text-sm text-gray-800 border border-gray-300 rounded-md bg-white hover:bg-gray-50"
            onClick={onAddCustom}
          >
            {t('capacityAssessment.admin.templateConditionOrderAddButton')}
          </UiButton>
        </div>
      </div>
    </div>
  );
};

export default ConditionOrderVisualEditor;
