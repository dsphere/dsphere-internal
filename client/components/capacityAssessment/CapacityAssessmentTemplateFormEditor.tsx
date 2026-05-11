import React, { useCallback, useId, useMemo, useState } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { PlainTextInput, UiButton } from '@/components/uicontrols';
import CapacityResourceIdMultiSelect from './CapacityResourceIdMultiSelect';
import ConditionOrderVisualEditor from './ConditionOrderVisualEditor';
import {
  idStringArrayToPayload,
  parseConditionOrderCodesFromUnknown,
  parseIdListUnknownToStringArray,
} from './capacityAssessmentFormShared';
import { useCapacityResourceCatalogs } from './useCapacityResourceCatalogs';

export type CapacityAssessmentTemplateFormEditorProps = {
  /** Full document when the drawer session opens (remount when key changes). */
  initialJsonText: string;
  onChange: (nextJsonText: string) => void;
};

const OWNED_KEYS = new Set([
  'id',
  'code',
  'name',
  'description',
  'condition_order',
  'default_app_service_ids',
  'default_component_ids',
  'is_default',
  'is_enabled',
  'created_at',
  'updated_at',
]);

const INPUT_CLASS =
  'w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500';
const TEXTAREA_CLASS = `${INPUT_CLASS} min-h-[88px] font-sans resize-y`;
const READONLY_CLASS = `${INPUT_CLASS} bg-gray-50 text-gray-600`;

function formatConditionOrderLines(codes: string[]): string {
  return codes.join('\n');
}

function parseLinesToConditionOrder(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseInitialRow(text: string): {
  preserved: Record<string, unknown>;
  code: string;
  name: string;
  description: string;
  conditionOrderText: string;
  defaultAppServiceIds: string[];
  defaultComponentIds: string[];
  is_default: boolean;
  is_enabled: boolean;
  idDisplay: string;
  createdAtDisplay: string;
  updatedAtDisplay: string;
} {
  try {
    const row = JSON.parse(text || '{}') as Record<string, unknown>;
    const preserved: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (!OWNED_KEYS.has(k)) preserved[k] = v;
    }
    return {
      preserved,
      code: typeof row.code === 'string' ? row.code : '',
      name: typeof row.name === 'string' ? row.name : '',
      description: row.description != null ? String(row.description) : '',
      conditionOrderText: formatConditionOrderLines(parseConditionOrderCodesFromUnknown(row.condition_order)),
      defaultAppServiceIds: parseIdListUnknownToStringArray(row.default_app_service_ids),
      defaultComponentIds: parseIdListUnknownToStringArray(row.default_component_ids),
      is_default: Boolean(row.is_default),
      is_enabled: row.is_enabled !== false,
      idDisplay: row.id != null ? String(row.id) : '',
      createdAtDisplay: row.created_at != null ? String(row.created_at) : '',
      updatedAtDisplay: row.updated_at != null ? String(row.updated_at) : '',
    };
  } catch {
    return {
      preserved: {},
      code: '',
      name: '',
      description: '',
      conditionOrderText: '',
      defaultAppServiceIds: [],
      defaultComponentIds: [],
      is_default: false,
      is_enabled: true,
      idDisplay: '',
      createdAtDisplay: '',
      updatedAtDisplay: '',
    };
  }
}

function buildJsonFromState(s: ReturnType<typeof parseInitialRow>): string {
  const condition_order = parseLinesToConditionOrder(s.conditionOrderText);
  const appIds = idStringArrayToPayload(s.defaultAppServiceIds);
  const compIds = idStringArrayToPayload(s.defaultComponentIds);

  const out: Record<string, unknown> = {
    ...s.preserved,
    code: s.code.trim(),
    name: s.name.trim(),
    description: s.description.trim() === '' ? null : s.description,
    condition_order,
    default_app_service_ids: appIds.length === 0 ? null : appIds,
    default_component_ids: compIds.length === 0 ? null : compIds,
    is_default: s.is_default,
    is_enabled: s.is_enabled,
  };

  if (s.idDisplay.trim() !== '') {
    const idRaw = s.idDisplay.trim();
    const idNum = Number(idRaw);
    out.id = Number.isFinite(idNum) && String(idNum) === idRaw ? idNum : idRaw;
  }
  if (s.createdAtDisplay.trim() !== '') out.created_at = s.createdAtDisplay;
  if (s.updatedAtDisplay.trim() !== '') out.updated_at = s.updatedAtDisplay;

  return JSON.stringify(out, null, 2);
}

/**
 * Structured form for `cap_evaluation_templates` rows (no JSON textareas for known fields).
 */
const CapacityAssessmentTemplateFormEditor: React.FC<CapacityAssessmentTemplateFormEditorProps> = ({
  initialJsonText,
  onChange,
}) => {
  const { t } = useLanguage();
  const appSelectId = useId();
  const compSelectId = useId();
  const { appItems, compItems, branchItems, loading: catalogLoading, error: catalogError } =
    useCapacityResourceCatalogs();
  const [state, setState] = useState(() => parseInitialRow(initialJsonText));
  const [showConditionOrderText, setShowConditionOrderText] = useState(false);

  const conditionOrderCodes = useMemo(
    () => parseLinesToConditionOrder(state.conditionOrderText),
    [state.conditionOrderText],
  );

  const commit = useCallback(
    (next: typeof state) => {
      setState(next);
      onChange(buildJsonFromState(next));
    },
    [onChange],
  );

  const showMeta = useMemo(() => Boolean(state.idDisplay || state.createdAtDisplay || state.updatedAtDisplay), [state]);

  const sectionClass = 'space-y-3 rounded-xl border border-gray-200 bg-gradient-to-b from-white to-gray-50/40 p-4 md:p-5';
  const labelClass = 'block text-sm font-medium text-gray-700';

  return (
    <div className="space-y-4 max-h-[min(70vh,560px)] overflow-y-auto pr-1 -mr-1">
      <div className={sectionClass}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.templateSectionBasic')}</h3>
        {showMeta ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {state.idDisplay ? (
              <div>
                <span className={labelClass}>{t('capacityAssessment.admin.templateFieldIdReadOnly')}</span>
                <PlainTextInput readOnly className={`${READONLY_CLASS} mt-1`} value={state.idDisplay} />
              </div>
            ) : null}
            {state.createdAtDisplay ? (
              <div>
                <span className={labelClass}>{t('capacityAssessment.admin.templateFieldCreatedAtReadOnly')}</span>
                <PlainTextInput readOnly className={`${READONLY_CLASS} mt-1`} value={state.createdAtDisplay} />
              </div>
            ) : null}
            {state.updatedAtDisplay ? (
              <div>
                <span className={labelClass}>{t('capacityAssessment.admin.templateFieldUpdatedAtReadOnly')}</span>
                <PlainTextInput readOnly className={`${READONLY_CLASS} mt-1`} value={state.updatedAtDisplay} />
              </div>
            ) : null}
          </div>
        ) : null}
        <div>
          <label className={labelClass} htmlFor="cap-tpl-code">
            {t('capacityAssessment.admin.templateFieldCode')}
          </label>
          <PlainTextInput
            id="cap-tpl-code"
            className={`${INPUT_CLASS} mt-1`}
            value={state.code}
            onChange={(e) => commit({ ...state, code: e.target.value })}
            autoComplete="off"
            name="capacityTemplateCode"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="cap-tpl-name">
            {t('capacityAssessment.admin.templateFieldName')}
          </label>
          <PlainTextInput
            id="cap-tpl-name"
            className={`${INPUT_CLASS} mt-1`}
            value={state.name}
            onChange={(e) => commit({ ...state, name: e.target.value })}
            autoComplete="off"
            name="capacityTemplateName"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="cap-tpl-desc">
            {t('capacityAssessment.admin.templateFieldDescription')}
          </label>
          <textarea
            id="cap-tpl-desc"
            className={`${TEXTAREA_CLASS} mt-1`}
            value={state.description}
            onChange={(e) => commit({ ...state, description: e.target.value })}
            rows={3}
            spellCheck
            name="capacityTemplateDescription"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_default}
            onChange={(e) => commit({ ...state, is_default: e.target.checked })}
            name="capacityTemplateIsDefault"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.templateFieldIsDefault')}</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_enabled}
            onChange={(e) => commit({ ...state, is_enabled: e.target.checked })}
            name="capacityTemplateIsEnabled"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.templateFieldIsEnabled')}</span>
        </label>
      </div>

      <div className={sectionClass}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.templateSectionConditionOrder')}</h3>
        <label className={labelClass} htmlFor="cap-tpl-condition-order-visual">
          {t('capacityAssessment.admin.templateFieldConditionOrder')}
        </label>
        <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.templateFieldConditionOrderHint')}</p>
        <div id="cap-tpl-condition-order-visual" className="mt-2">
          <ConditionOrderVisualEditor
            codes={conditionOrderCodes}
            onCodesChange={(codes) => {
              setState((prev) => {
                const next = { ...prev, conditionOrderText: formatConditionOrderLines(codes) };
                onChange(buildJsonFromState(next));
                return next;
              });
            }}
            branchCatalog={branchItems}
            catalogLoading={catalogLoading}
          />
        </div>
        {conditionOrderCodes.length > 0 ? (
          <div className="mt-3 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-950">
            <span className="font-medium text-indigo-900">{t('capacityAssessment.admin.templateConditionOrderChainLabel')}</span>{' '}
            <code className="font-mono text-indigo-950 break-all">{conditionOrderCodes.join(' → ')}</code>
          </div>
        ) : null}
        <UiButton
          type="button"
          className="mt-2 text-sm text-blue-600 hover:text-blue-800 hover:underline bg-transparent p-0 h-auto font-normal shadow-none border-0"
          onClick={() => setShowConditionOrderText((v) => !v)}
        >
          {showConditionOrderText
            ? t('capacityAssessment.admin.templateConditionOrderHideTextEditor')
            : t('capacityAssessment.admin.templateConditionOrderShowTextEditor')}
        </UiButton>
        {showConditionOrderText ? (
          <>
            <p className="text-xs text-gray-500 mt-2">{t('capacityAssessment.admin.templateConditionOrderTextHint')}</p>
            <textarea
              id="cap-tpl-condition-order"
              className={`${TEXTAREA_CLASS} mt-1`}
              value={state.conditionOrderText}
              onChange={(e) => commit({ ...state, conditionOrderText: e.target.value })}
              spellCheck={false}
              rows={6}
              name="capacityTemplateConditionOrder"
            />
          </>
        ) : null}
      </div>

      <div className={sectionClass}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.templateSectionDefaults')}</h3>
        <div>
          <label className={labelClass} htmlFor={appSelectId}>
            {t('capacityAssessment.admin.templateFieldDefaultAppServiceIds')}
          </label>
          <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.templateFieldDefaultAppServiceIdsHint')}</p>
          <div className="mt-1">
            <CapacityResourceIdMultiSelect
              inputId={appSelectId}
              items={appItems}
              selectedIds={state.defaultAppServiceIds}
              onChange={(ids) => commit({ ...state, defaultAppServiceIds: ids })}
              loading={catalogLoading}
              loadError={catalogError}
              placeholder={t('capacityAssessment.admin.resourceIdMultiPlaceholder')}
              searchPlaceholder={t('capacityAssessment.admin.resourceIdSearchPlaceholder')}
              emptyListHint={t('capacityAssessment.admin.resourceIdEmptyAppServices')}
              noSearchResultsHint={t('capacityAssessment.admin.resourceIdNoSearchResults')}
              loadingHint={t('capacityAssessment.admin.resourceCatalogLoading')}
              loadErrorHint={t('capacityAssessment.admin.resourceCatalogLoadError')}
              unknownSelectionHint={t('capacityAssessment.admin.resourceIdUnknownSelection')}
            />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor={compSelectId}>
            {t('capacityAssessment.admin.templateFieldDefaultComponentIds')}
          </label>
          <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.templateFieldDefaultComponentIdsHint')}</p>
          <div className="mt-1">
            <CapacityResourceIdMultiSelect
              inputId={compSelectId}
              items={compItems}
              selectedIds={state.defaultComponentIds}
              onChange={(ids) => commit({ ...state, defaultComponentIds: ids })}
              loading={catalogLoading}
              loadError={catalogError}
              placeholder={t('capacityAssessment.admin.resourceIdMultiPlaceholder')}
              searchPlaceholder={t('capacityAssessment.admin.resourceIdSearchPlaceholder')}
              emptyListHint={t('capacityAssessment.admin.resourceIdEmptyComponentTypes')}
              noSearchResultsHint={t('capacityAssessment.admin.resourceIdNoSearchResults')}
              loadingHint={t('capacityAssessment.admin.resourceCatalogLoading')}
              loadErrorHint={t('capacityAssessment.admin.resourceCatalogLoadError')}
              unknownSelectionHint={t('capacityAssessment.admin.resourceIdUnknownSelection')}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default CapacityAssessmentTemplateFormEditor;
