import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { ComboBox, PlainTextInput, UiButton } from '@/components/uicontrols';
import {
  CAP_FORM_INPUT_CLASS,
  CAP_FORM_READONLY_CLASS,
  CAP_FORM_TEXTAREA_CLASS,
  formatIdList,
  idStringArrayToPayload,
  jsonObjectToKeyValueRows,
  keyValueRowsToJsonObject,
  optionalDecimalString,
  parseDecimalOrNull,
  parseIdListText,
  parseIdListUnknownToStringArray,
  parseIntOrDefault,
  parseOptionalInt,
  parseConditionOrderCodesFromUnknown,
  splitPreserved,
} from './capacityAssessmentFormShared';
import CapacityResourceIdMultiSelect from './CapacityResourceIdMultiSelect';
import { useCapacityResourceCatalogs } from './useCapacityResourceCatalogs';

export type CapacityAssessmentCollectionEntity =
  | 'resource-specs'
  | 'app-services'
  | 'component-types'
  | 'condition-branches'
  | 'calculation-rules';

export type CapacityAssessmentCollectionFormEditorProps = {
  entity: CapacityAssessmentCollectionEntity;
  initialJsonText: string;
  onChange: (nextJsonText: string) => void;
};

const SECTION = 'space-y-3 rounded-xl border border-gray-200 bg-gradient-to-b from-white to-gray-50/40 p-4 md:p-5';
const LABEL = 'block text-sm font-medium text-gray-700';

function emit(row: Record<string, unknown>): string {
  return JSON.stringify(row, null, 2);
}

function MetaFields(props: {
  idDisplay: string;
  createdAtDisplay: string;
  updatedAtDisplay: string;
}) {
  const { t } = useLanguage();
  const show = Boolean(props.idDisplay || props.createdAtDisplay || props.updatedAtDisplay);
  if (!show) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {props.idDisplay ? (
        <div>
          <span className={LABEL}>{t('capacityAssessment.admin.templateFieldIdReadOnly')}</span>
          <PlainTextInput readOnly className={`${CAP_FORM_READONLY_CLASS} mt-1`} value={props.idDisplay} />
        </div>
      ) : null}
      {props.createdAtDisplay ? (
        <div>
          <span className={LABEL}>{t('capacityAssessment.admin.templateFieldCreatedAtReadOnly')}</span>
          <PlainTextInput readOnly className={`${CAP_FORM_READONLY_CLASS} mt-1`} value={props.createdAtDisplay} />
        </div>
      ) : null}
      {props.updatedAtDisplay ? (
        <div>
          <span className={LABEL}>{t('capacityAssessment.admin.templateFieldUpdatedAtReadOnly')}</span>
          <PlainTextInput readOnly className={`${CAP_FORM_READONLY_CLASS} mt-1`} value={props.updatedAtDisplay} />
        </div>
      ) : null}
    </div>
  );
}

function JsonObjectOrFallbackEditor(props: {
  titleKey: string;
  hintKey: string;
  value: unknown;
  onChange: (next: unknown) => void;
  /** When the value is not a plain object, show raw JSON textarea. */
  rawFallbackLabelKey: string;
}) {
  const { t } = useLanguage();
  const isPlainObject =
    props.value !== null && typeof props.value === 'object' && !Array.isArray(props.value) && !(props.value instanceof Date);

  const [rawFallback, setRawFallback] = useState(() =>
    !isPlainObject && props.value !== undefined && props.value !== null ? JSON.stringify(props.value, null, 2) : '',
  );

  const rows = useMemo(
    () => (isPlainObject ? jsonObjectToKeyValueRows((props.value as Record<string, unknown>) || {}) : []),
    [isPlainObject, props.value],
  );

  const syncObject = useCallback(
    (nextRows: Array<{ key: string; valueText: string }>) => {
      const obj = keyValueRowsToJsonObject(nextRows);
      props.onChange(Object.keys(obj).length === 0 ? null : obj);
    },
    [props.onChange],
  );

  if (!isPlainObject) {
    return (
      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-gray-900">{t(props.titleKey)}</h4>
        <p className="text-xs text-gray-500">{t(props.hintKey)}</p>
        <p className="text-xs text-amber-800">{t(props.rawFallbackLabelKey)}</p>
        <textarea
          className={`${CAP_FORM_TEXTAREA_CLASS} min-h-[120px] text-sm`}
          value={rawFallback}
          onChange={(e) => {
            const v = e.target.value;
            setRawFallback(v);
            try {
              props.onChange(JSON.parse(v || 'null') as unknown);
            } catch {
              props.onChange(v);
            }
          }}
          spellCheck={false}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold text-gray-900">{t(props.titleKey)}</h4>
      <p className="text-xs text-gray-500">{t(props.hintKey)}</p>
      <div className="space-y-2">
        {rows.map((row, idx) => (
          <div key={`${row.key}-${idx}`} className="flex flex-wrap gap-2 items-start">
            <PlainTextInput
              className={`${CAP_FORM_INPUT_CLASS} flex-1 min-w-[120px]`}
              placeholder={t('capacityAssessment.admin.formKeyValueKey')}
              value={row.key}
              onChange={(e) => {
                const next = rows.slice();
                next[idx] = { ...row, key: e.target.value };
                syncObject(next);
              }}
              name={`capKvKey-${idx}`}
            />
            <textarea
              className={`${CAP_FORM_TEXTAREA_CLASS} flex-[2] min-w-[200px] min-h-[72px] text-sm`}
              placeholder={t('capacityAssessment.admin.formKeyValueValue')}
              value={row.valueText}
              onChange={(e) => {
                const next = rows.slice();
                next[idx] = { ...row, valueText: e.target.value };
                syncObject(next);
              }}
              spellCheck={false}
              name={`capKvVal-${idx}`}
            />
            <UiButton
              type="button"
              className="shrink-0 px-2 py-1.5 text-xs text-red-700 border border-red-200 rounded-md hover:bg-red-50"
              onClick={() => syncObject(rows.filter((_, i) => i !== idx))}
            >
              {t('capacityAssessment.admin.formRemoveRow')}
            </UiButton>
          </div>
        ))}
        <UiButton
          type="button"
          className="text-sm text-blue-700 border border-blue-200 rounded-md px-3 py-1.5 hover:bg-blue-50"
          onClick={() => syncObject([...rows, { key: '', valueText: '' }])}
        >
          {t('capacityAssessment.admin.formAddRow')}
        </UiButton>
      </div>
    </div>
  );
}

type OptionRow = { key: string; label: string; description: string; extra: Record<string, unknown> };

function parseOptionsFromRow(raw: unknown): OptionRow[] {
  const empty = (): OptionRow => ({ key: '', label: '', description: '', extra: {} });
  if (!Array.isArray(raw) || raw.length === 0) return [empty()];
  return raw.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { key: '', label: '', description: '', extra: {} };
    }
    const o = item as Record<string, unknown>;
    const key = o.key != null ? String(o.key) : '';
    const label = o.label != null ? String(o.label) : '';
    const description = o.description != null ? String(o.description) : '';
    const extra = { ...o };
    delete extra.key;
    delete extra.label;
    delete extra.description;
    return { key, label, description, extra };
  });
}

function buildOptionsPayload(rows: OptionRow[]): unknown[] {
  return rows
    .filter((r) => r.key.trim() !== '')
    .map((r) => {
      const base: Record<string, unknown> = {
        key: r.key.trim(),
        ...(r.label.trim() !== '' ? { label: r.label.trim() } : {}),
        ...(r.description.trim() !== '' ? { description: r.description.trim() } : {}),
        ...r.extra,
      };
      return base;
    });
}

/** Keys from a condition branch `options` array for calculation-rule `branch_option_key` pickers. */
function optionKeysFromBranchOptions(raw: unknown): Array<{ value: string; label: string; meta: string }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ value: string; label: string; meta: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const key = o.key != null ? String(o.key).trim() : '';
    if (!key) continue;
    const label = o.label != null ? String(o.label).trim() : key;
    out.push({ value: key, label, meta: key });
  }
  return out;
}

// --- resource-specs ---

const RS_OWNED = new Set([
  'id',
  'code',
  'name',
  'description',
  'cpu_cores',
  'memory_gb',
  'storage_gb',
  'is_default',
  'is_enabled',
  'created_at',
  'updated_at',
]);

function ResourceSpecForm({ initialJsonText, onChange }: { initialJsonText: string; onChange: (s: string) => void }) {
  const { t } = useLanguage();
  const [state, setState] = useState(() => {
    try {
      const row = JSON.parse(initialJsonText || '{}') as Record<string, unknown>;
      const { preserved, core } = splitPreserved(row, RS_OWNED);
      return {
        preserved,
        code: typeof core.code === 'string' ? core.code : '',
        name: typeof core.name === 'string' ? core.name : '',
        description: core.description != null ? String(core.description) : '',
        cpu: optionalDecimalString(core.cpu_cores),
        mem: optionalDecimalString(core.memory_gb),
        sto: optionalDecimalString(core.storage_gb),
        is_default: Boolean(core.is_default),
        is_enabled: core.is_enabled !== false,
        idDisplay: core.id != null ? String(core.id) : '',
        createdAtDisplay: core.created_at != null ? String(core.created_at) : '',
        updatedAtDisplay: core.updated_at != null ? String(core.updated_at) : '',
      };
    } catch {
      return {
        preserved: {} as Record<string, unknown>,
        code: '',
        name: '',
        description: '',
        cpu: '',
        mem: '',
        sto: '',
        is_default: false,
        is_enabled: true,
        idDisplay: '',
        createdAtDisplay: '',
        updatedAtDisplay: '',
      };
    }
  });

  const commit = useCallback(
    (next: typeof state) => {
      setState(next);
      const out: Record<string, unknown> = {
        ...next.preserved,
        code: next.code.trim(),
        name: next.name.trim(),
        description: next.description.trim() === '' ? null : next.description,
        cpu_cores: parseDecimalOrNull(next.cpu),
        memory_gb: parseDecimalOrNull(next.mem),
        storage_gb: parseDecimalOrNull(next.sto),
        is_default: next.is_default,
        is_enabled: next.is_enabled,
      };
      if (next.idDisplay.trim() !== '') out.id = next.idDisplay;
      if (next.createdAtDisplay.trim() !== '') out.created_at = next.createdAtDisplay;
      if (next.updatedAtDisplay.trim() !== '') out.updated_at = next.updatedAtDisplay;
      onChange(emit(out));
    },
    [onChange],
  );

  return (
    <div className="space-y-4 max-h-[min(70vh,560px)] overflow-y-auto pr-1 -mr-1">
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBasic')}</h3>
        <MetaFields
          idDisplay={state.idDisplay}
          createdAtDisplay={state.createdAtDisplay}
          updatedAtDisplay={state.updatedAtDisplay}
        />
        <div>
          <label className={LABEL} htmlFor="cap-rs-code">
            {t('capacityAssessment.admin.templateFieldCode')}
          </label>
          <PlainTextInput
            id="cap-rs-code"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.code}
            onChange={(e) => commit({ ...state, code: e.target.value })}
            name="capRsCode"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-rs-name">
            {t('capacityAssessment.admin.templateFieldName')}
          </label>
          <PlainTextInput
            id="cap-rs-name"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.name}
            onChange={(e) => commit({ ...state, name: e.target.value })}
            name="capRsName"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-rs-desc">
            {t('capacityAssessment.admin.templateFieldDescription')}
          </label>
          <textarea
            id="cap-rs-desc"
            className={`${CAP_FORM_TEXTAREA_CLASS} mt-1`}
            value={state.description}
            onChange={(e) => commit({ ...state, description: e.target.value })}
            rows={3}
            name="capRsDescription"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_default}
            onChange={(e) => commit({ ...state, is_default: e.target.checked })}
            name="capRsIsDefault"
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
            name="capRsIsEnabled"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.templateFieldIsEnabled')}</span>
        </label>
      </div>
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBase')}</h3>
        <div>
          <label className={LABEL} htmlFor="cap-rs-cpu">
            {t('capacityAssessment.colCpu')}
          </label>
          <PlainTextInput
            id="cap-rs-cpu"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.cpu}
            onChange={(e) => commit({ ...state, cpu: e.target.value })}
            inputMode="decimal"
            name="capRsCpu"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-rs-mem">
            {t('capacityAssessment.colMemory')}
          </label>
          <PlainTextInput
            id="cap-rs-mem"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.mem}
            onChange={(e) => commit({ ...state, mem: e.target.value })}
            inputMode="decimal"
            name="capRsMemory"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-rs-sto">
            {t('capacityAssessment.colStorage')}
          </label>
          <PlainTextInput
            id="cap-rs-sto"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.sto}
            onChange={(e) => commit({ ...state, sto: e.target.value })}
            inputMode="decimal"
            name="capRsStorage"
          />
        </div>
      </div>
    </div>
  );
}

// --- app-services ---

const AS_OWNED = new Set([
  'id',
  'code',
  'display_name',
  'category',
  'is_required',
  'allow_colocation',
  'max_instances_per_host',
  'base_cpu',
  'base_memory',
  'base_storage',
  'step_cpu',
  'step_memory',
  'step_storage',
  'step_per_users',
  'instance_increment_per_step',
  'round_up',
  'is_enabled',
  'extra_config',
  'created_at',
  'updated_at',
]);

function AppServiceForm({ initialJsonText, onChange }: { initialJsonText: string; onChange: (s: string) => void }) {
  const { t } = useLanguage();
  const [state, setState] = useState(() => {
    try {
      const row = JSON.parse(initialJsonText || '{}') as Record<string, unknown>;
      const { preserved, core } = splitPreserved(row, AS_OWNED);
      return {
        preserved,
        code: typeof core.code === 'string' ? core.code : '',
        display_name: typeof core.display_name === 'string' ? core.display_name : '',
        category: core.category != null ? String(core.category) : '',
        is_required: core.is_required !== false,
        allow_colocation: Boolean(core.allow_colocation),
        max_instances_per_host: String(parseIntOrDefault(String(core.max_instances_per_host ?? '2'), 2)),
        base_cpu: optionalDecimalString(core.base_cpu),
        base_memory: optionalDecimalString(core.base_memory),
        base_storage: optionalDecimalString(core.base_storage),
        step_cpu: optionalDecimalString(core.step_cpu),
        step_memory: optionalDecimalString(core.step_memory),
        step_storage: optionalDecimalString(core.step_storage),
        step_per_users: String(parseIntOrDefault(String(core.step_per_users ?? '1000'), 1000)),
        instance_increment: optionalDecimalString(core.instance_increment_per_step),
        round_up: core.round_up !== false,
        is_enabled: core.is_enabled !== false,
        extra_config: core.extra_config,
        idDisplay: core.id != null ? String(core.id) : '',
        createdAtDisplay: core.created_at != null ? String(core.created_at) : '',
        updatedAtDisplay: core.updated_at != null ? String(core.updated_at) : '',
      };
    } catch {
      return {
        preserved: {} as Record<string, unknown>,
        code: '',
        display_name: '',
        category: '',
        is_required: true,
        allow_colocation: false,
        max_instances_per_host: '2',
        base_cpu: '',
        base_memory: '',
        base_storage: '',
        step_cpu: '',
        step_memory: '',
        step_storage: '',
        step_per_users: '1000',
        instance_increment: '',
        round_up: true,
        is_enabled: true,
        extra_config: null as unknown,
        idDisplay: '',
        createdAtDisplay: '',
        updatedAtDisplay: '',
      };
    }
  });

  const commit = useCallback(
    (next: typeof state) => {
      setState(next);
      const inst = parseDecimalOrNull(next.instance_increment);
      const out: Record<string, unknown> = {
        ...next.preserved,
        code: next.code.trim(),
        display_name: next.display_name.trim(),
        category: next.category.trim() === '' ? null : next.category.trim(),
        is_required: next.is_required,
        allow_colocation: next.allow_colocation,
        max_instances_per_host: parseIntOrDefault(next.max_instances_per_host, 2),
        base_cpu: parseDecimalOrNull(next.base_cpu),
        base_memory: parseDecimalOrNull(next.base_memory),
        base_storage: parseDecimalOrNull(next.base_storage),
        step_cpu: parseDecimalOrNull(next.step_cpu),
        step_memory: parseDecimalOrNull(next.step_memory),
        step_storage: parseDecimalOrNull(next.step_storage),
        step_per_users: parseIntOrDefault(next.step_per_users, 1000),
        instance_increment_per_step: inst ?? 0,
        round_up: next.round_up,
        is_enabled: next.is_enabled,
        extra_config: next.extra_config,
      };
      if (next.idDisplay.trim() !== '') out.id = next.idDisplay;
      if (next.createdAtDisplay.trim() !== '') out.created_at = next.createdAtDisplay;
      if (next.updatedAtDisplay.trim() !== '') out.updated_at = next.updatedAtDisplay;
      onChange(emit(out));
    },
    [onChange],
  );

  return (
    <div className="space-y-4 max-h-[min(70vh,560px)] overflow-y-auto pr-1 -mr-1">
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBasic')}</h3>
        <MetaFields
          idDisplay={state.idDisplay}
          createdAtDisplay={state.createdAtDisplay}
          updatedAtDisplay={state.updatedAtDisplay}
        />
        <div>
          <label className={LABEL} htmlFor="cap-as-code">
            {t('capacityAssessment.admin.templateFieldCode')}
          </label>
          <PlainTextInput
            id="cap-as-code"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.code}
            onChange={(e) => commit({ ...state, code: e.target.value })}
            name="capAsCode"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-as-dn">
            {t('capacityAssessment.admin.formFieldDisplayName')}
          </label>
          <PlainTextInput
            id="cap-as-dn"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.display_name}
            onChange={(e) => commit({ ...state, display_name: e.target.value })}
            name="capAsDisplayName"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-as-cat">
            {t('capacityAssessment.admin.formFieldCategory')}
          </label>
          <PlainTextInput
            id="cap-as-cat"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.category}
            onChange={(e) => commit({ ...state, category: e.target.value })}
            name="capAsCategory"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_required}
            onChange={(e) => commit({ ...state, is_required: e.target.checked })}
            name="capAsIsRequired"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.formFieldIsRequired')}</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.allow_colocation}
            onChange={(e) => commit({ ...state, allow_colocation: e.target.checked })}
            name="capAsAllowColocation"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.formFieldAllowColocation')}</span>
        </label>
        <div>
          <label className={LABEL} htmlFor="cap-as-max">
            {t('capacityAssessment.admin.formFieldMaxInstancesPerHost')}
          </label>
          <PlainTextInput
            id="cap-as-max"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.max_instances_per_host}
            onChange={(e) => commit({ ...state, max_instances_per_host: e.target.value })}
            inputMode="numeric"
            name="capAsMaxInstances"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_enabled}
            onChange={(e) => commit({ ...state, is_enabled: e.target.checked })}
            name="capAsIsEnabled"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.templateFieldIsEnabled')}</span>
        </label>
      </div>
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBase')}</h3>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colCpu')} (base)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.base_cpu}
            onChange={(e) => commit({ ...state, base_cpu: e.target.value })}
            inputMode="decimal"
            name="capAsBaseCpu"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colMemory')} (base)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.base_memory}
            onChange={(e) => commit({ ...state, base_memory: e.target.value })}
            inputMode="decimal"
            name="capAsBaseMem"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colStorage')} (base)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.base_storage}
            onChange={(e) => commit({ ...state, base_storage: e.target.value })}
            inputMode="decimal"
            name="capAsBaseSto"
          />
        </div>
      </div>
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionStep')}</h3>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colCpu')} (step)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_cpu}
            onChange={(e) => commit({ ...state, step_cpu: e.target.value })}
            inputMode="decimal"
            name="capAsStepCpu"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colMemory')} (step)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_memory}
            onChange={(e) => commit({ ...state, step_memory: e.target.value })}
            inputMode="decimal"
            name="capAsStepMem"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colStorage')} (step)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_storage}
            onChange={(e) => commit({ ...state, step_storage: e.target.value })}
            inputMode="decimal"
            name="capAsStepSto"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-as-spu">
            {t('capacityAssessment.admin.formFieldStepPerUsers')}
          </label>
          <PlainTextInput
            id="cap-as-spu"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_per_users}
            onChange={(e) => commit({ ...state, step_per_users: e.target.value })}
            inputMode="numeric"
            name="capAsStepPerUsers"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-as-ii">
            {t('capacityAssessment.admin.formFieldInstanceIncrement')}
          </label>
          <PlainTextInput
            id="cap-as-ii"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.instance_increment}
            onChange={(e) => commit({ ...state, instance_increment: e.target.value })}
            inputMode="decimal"
            name="capAsInstIncr"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.round_up}
            onChange={(e) => commit({ ...state, round_up: e.target.checked })}
            name="capAsRoundUp"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.formFieldRoundUp')}</span>
        </label>
      </div>
      <div className={SECTION}>
        <JsonObjectOrFallbackEditor
          titleKey="capacityAssessment.admin.formSectionExtraConfig"
          hintKey="capacityAssessment.admin.formExtraConfigHint"
          rawFallbackLabelKey="capacityAssessment.admin.formNonObjectJsonFallback"
          value={state.extra_config}
          onChange={(v) => commit({ ...state, extra_config: v })}
        />
      </div>
    </div>
  );
}

// --- component-types ---

const CT_OWNED = new Set([
  'id',
  'code',
  'name',
  'category',
  'calc_mode',
  'min_cpu',
  'min_memory',
  'min_storage',
  'min_count',
  'step_cpu',
  'step_memory',
  'step_storage',
  'step_count',
  'step_per_users',
  'round_up',
  'is_enabled',
  'extra_config',
  'created_at',
  'updated_at',
]);

function ComponentTypeForm({ initialJsonText, onChange }: { initialJsonText: string; onChange: (s: string) => void }) {
  const { t } = useLanguage();
  const [state, setState] = useState(() => {
    try {
      const row = JSON.parse(initialJsonText || '{}') as Record<string, unknown>;
      const { preserved, core } = splitPreserved(row, CT_OWNED);
      return {
        preserved,
        code: typeof core.code === 'string' ? core.code : '',
        name: typeof core.name === 'string' ? core.name : '',
        category: core.category != null ? String(core.category) : '',
        calc_mode: typeof core.calc_mode === 'string' ? core.calc_mode : 'step',
        min_cpu: optionalDecimalString(core.min_cpu),
        min_memory: optionalDecimalString(core.min_memory),
        min_storage: optionalDecimalString(core.min_storage),
        min_count: optionalDecimalString(core.min_count),
        step_cpu: optionalDecimalString(core.step_cpu),
        step_memory: optionalDecimalString(core.step_memory),
        step_storage: optionalDecimalString(core.step_storage),
        step_count: optionalDecimalString(core.step_count),
        step_per_users: core.step_per_users != null ? String(core.step_per_users) : '',
        round_up: core.round_up !== false,
        is_enabled: core.is_enabled !== false,
        extra_config: core.extra_config,
        idDisplay: core.id != null ? String(core.id) : '',
        createdAtDisplay: core.created_at != null ? String(core.created_at) : '',
        updatedAtDisplay: core.updated_at != null ? String(core.updated_at) : '',
      };
    } catch {
      return {
        preserved: {} as Record<string, unknown>,
        code: '',
        name: '',
        category: '',
        calc_mode: 'step',
        min_cpu: '',
        min_memory: '',
        min_storage: '',
        min_count: '',
        step_cpu: '',
        step_memory: '',
        step_storage: '',
        step_count: '',
        step_per_users: '',
        round_up: true,
        is_enabled: true,
        extra_config: null as unknown,
        idDisplay: '',
        createdAtDisplay: '',
        updatedAtDisplay: '',
      };
    }
  });

  const commit = useCallback(
    (next: typeof state) => {
      setState(next);
      const out: Record<string, unknown> = {
        ...next.preserved,
        code: next.code.trim(),
        name: next.name.trim(),
        category: next.category.trim() === '' ? null : next.category.trim(),
        calc_mode: next.calc_mode.trim() || 'step',
        min_cpu: parseDecimalOrNull(next.min_cpu),
        min_memory: parseDecimalOrNull(next.min_memory),
        min_storage: parseDecimalOrNull(next.min_storage),
        min_count: parseDecimalOrNull(next.min_count),
        step_cpu: parseDecimalOrNull(next.step_cpu),
        step_memory: parseDecimalOrNull(next.step_memory),
        step_storage: parseDecimalOrNull(next.step_storage),
        step_count: parseDecimalOrNull(next.step_count),
        step_per_users: parseOptionalInt(next.step_per_users),
        round_up: next.round_up,
        is_enabled: next.is_enabled,
        extra_config: next.extra_config,
      };
      if (next.idDisplay.trim() !== '') out.id = next.idDisplay;
      if (next.createdAtDisplay.trim() !== '') out.created_at = next.createdAtDisplay;
      if (next.updatedAtDisplay.trim() !== '') out.updated_at = next.updatedAtDisplay;
      onChange(emit(out));
    },
    [onChange],
  );

  return (
    <div className="space-y-4 max-h-[min(70vh,560px)] overflow-y-auto pr-1 -mr-1">
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBasic')}</h3>
        <MetaFields
          idDisplay={state.idDisplay}
          createdAtDisplay={state.createdAtDisplay}
          updatedAtDisplay={state.updatedAtDisplay}
        />
        <div>
          <label className={LABEL} htmlFor="cap-ct-code">
            {t('capacityAssessment.admin.templateFieldCode')}
          </label>
          <PlainTextInput
            id="cap-ct-code"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.code}
            onChange={(e) => commit({ ...state, code: e.target.value })}
            name="capCtCode"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-ct-name">
            {t('capacityAssessment.admin.templateFieldName')}
          </label>
          <PlainTextInput
            id="cap-ct-name"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.name}
            onChange={(e) => commit({ ...state, name: e.target.value })}
            name="capCtName"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-ct-cat">
            {t('capacityAssessment.admin.formFieldCategory')}
          </label>
          <PlainTextInput
            id="cap-ct-cat"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.category}
            onChange={(e) => commit({ ...state, category: e.target.value })}
            name="capCtCategory"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-ct-mode">
            {t('capacityAssessment.admin.formFieldCalcMode')}
          </label>
          <PlainTextInput
            id="cap-ct-mode"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.calc_mode}
            onChange={(e) => commit({ ...state, calc_mode: e.target.value })}
            name="capCtCalcMode"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_enabled}
            onChange={(e) => commit({ ...state, is_enabled: e.target.checked })}
            name="capCtIsEnabled"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.templateFieldIsEnabled')}</span>
        </label>
      </div>
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBase')}</h3>
        <div>
          <label className={LABEL}>{t('capacityAssessment.admin.formFieldMinCount')}</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.min_count}
            onChange={(e) => commit({ ...state, min_count: e.target.value })}
            inputMode="decimal"
            name="capCtMinCount"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colCpu')} (min)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.min_cpu}
            onChange={(e) => commit({ ...state, min_cpu: e.target.value })}
            inputMode="decimal"
            name="capCtMinCpu"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colMemory')} (min)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.min_memory}
            onChange={(e) => commit({ ...state, min_memory: e.target.value })}
            inputMode="decimal"
            name="capCtMinMem"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colStorage')} (min)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.min_storage}
            onChange={(e) => commit({ ...state, min_storage: e.target.value })}
            inputMode="decimal"
            name="capCtMinSto"
          />
        </div>
      </div>
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionStep')}</h3>
        <div>
          <label className={LABEL}>{t('capacityAssessment.admin.formFieldStepCount')}</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_count}
            onChange={(e) => commit({ ...state, step_count: e.target.value })}
            inputMode="decimal"
            name="capCtStepCount"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colCpu')} (step)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_cpu}
            onChange={(e) => commit({ ...state, step_cpu: e.target.value })}
            inputMode="decimal"
            name="capCtStepCpu"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colMemory')} (step)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_memory}
            onChange={(e) => commit({ ...state, step_memory: e.target.value })}
            inputMode="decimal"
            name="capCtStepMem"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.colStorage')} (step)</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_storage}
            onChange={(e) => commit({ ...state, step_storage: e.target.value })}
            inputMode="decimal"
            name="capCtStepSto"
          />
        </div>
        <div>
          <label className={LABEL}>{t('capacityAssessment.admin.formFieldStepPerUsers')}</label>
          <PlainTextInput
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.step_per_users}
            onChange={(e) => commit({ ...state, step_per_users: e.target.value })}
            inputMode="numeric"
            name="capCtStepPerUsers"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.round_up}
            onChange={(e) => commit({ ...state, round_up: e.target.checked })}
            name="capCtRoundUp"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.formFieldRoundUp')}</span>
        </label>
      </div>
      <div className={SECTION}>
        <JsonObjectOrFallbackEditor
          titleKey="capacityAssessment.admin.formSectionExtraConfig"
          hintKey="capacityAssessment.admin.formExtraConfigHint"
          rawFallbackLabelKey="capacityAssessment.admin.formNonObjectJsonFallback"
          value={state.extra_config}
          onChange={(v) => commit({ ...state, extra_config: v })}
        />
      </div>
    </div>
  );
}

// --- condition-branches ---

const CB_OWNED = new Set([
  'id',
  'code',
  'name',
  'options',
  'default_option_key',
  'is_required',
  'is_enabled',
  'created_at',
  'updated_at',
]);

function ConditionBranchForm({ initialJsonText, onChange }: { initialJsonText: string; onChange: (s: string) => void }) {
  const { t } = useLanguage();
  const defaultOptionComboId = useId();
  const [state, setState] = useState(() => {
    try {
      const row = JSON.parse(initialJsonText || '{}') as Record<string, unknown>;
      const { preserved, core } = splitPreserved(row, CB_OWNED);
      return {
        preserved,
        code: typeof core.code === 'string' ? core.code : '',
        name: typeof core.name === 'string' ? core.name : '',
        optionRows: parseOptionsFromRow(core.options),
        default_option_key: core.default_option_key != null ? String(core.default_option_key) : '',
        is_required: core.is_required !== false,
        is_enabled: core.is_enabled !== false,
        idDisplay: core.id != null ? String(core.id) : '',
        createdAtDisplay: core.created_at != null ? String(core.created_at) : '',
        updatedAtDisplay: core.updated_at != null ? String(core.updated_at) : '',
      };
    } catch {
      return {
        preserved: {} as Record<string, unknown>,
        code: '',
        name: '',
        optionRows: [{ key: '', label: '', description: '', extra: {} }] as OptionRow[],
        default_option_key: '',
        is_required: true,
        is_enabled: true,
        idDisplay: '',
        createdAtDisplay: '',
        updatedAtDisplay: '',
      };
    }
  });

  const commit = useCallback(
    (next: typeof state) => {
      setState(next);
      const out: Record<string, unknown> = {
        ...next.preserved,
        code: next.code.trim(),
        name: next.name.trim(),
        options: buildOptionsPayload(next.optionRows),
        default_option_key: next.default_option_key.trim() === '' ? null : next.default_option_key.trim(),
        is_required: next.is_required,
        is_enabled: next.is_enabled,
      };
      if (next.idDisplay.trim() !== '') out.id = next.idDisplay;
      if (next.createdAtDisplay.trim() !== '') out.created_at = next.createdAtDisplay;
      if (next.updatedAtDisplay.trim() !== '') out.updated_at = next.updatedAtDisplay;
      onChange(emit(out));
    },
    [onChange],
  );

  const optionKeysSorted = useMemo(() => {
    const keys = new Set<string>();
    for (const r of state.optionRows) {
      const k = r.key.trim();
      if (k) keys.add(k);
    }
    return [...keys].sort();
  }, [state.optionRows]);

  const defaultKeyOptions = useMemo(
    () => [
      { value: '', label: t('capacityAssessment.admin.formDefaultOptionNone') },
      ...optionKeysSorted.map((k) => ({ value: k, label: k })),
    ],
    [optionKeysSorted, t],
  );

  const defaultKeyTrimmed = state.default_option_key.trim();
  const defaultKeyMismatch =
    defaultKeyTrimmed !== '' && !optionKeysSorted.includes(defaultKeyTrimmed);

  return (
    <div className="space-y-4 max-h-[min(70vh,560px)] overflow-y-auto pr-1 -mr-1">
      <div className="rounded-lg border border-blue-100 bg-blue-50/90 px-4 py-3 text-sm text-blue-950">
        <p className="font-medium text-blue-900">{t('capacityAssessment.admin.conditionBranchHelpTitle')}</p>
        <ol className="mt-2 list-decimal list-inside space-y-1 text-xs text-blue-900/90 leading-relaxed">
          <li>{t('capacityAssessment.admin.conditionBranchHelpLine1')}</li>
          <li>{t('capacityAssessment.admin.conditionBranchHelpLine2')}</li>
          <li>{t('capacityAssessment.admin.conditionBranchHelpLine3')}</li>
        </ol>
      </div>

      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBasic')}</h3>
        <MetaFields
          idDisplay={state.idDisplay}
          createdAtDisplay={state.createdAtDisplay}
          updatedAtDisplay={state.updatedAtDisplay}
        />
        <div>
          <label className={LABEL} htmlFor="cap-cb-code">
            {t('capacityAssessment.admin.templateFieldCode')}
          </label>
          <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.conditionBranchFieldCodeHint')}</p>
          <PlainTextInput
            id="cap-cb-code"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.code}
            onChange={(e) => commit({ ...state, code: e.target.value })}
            name="capCbCode"
            autoComplete="off"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="cap-cb-name">
            {t('capacityAssessment.admin.templateFieldName')}
          </label>
          <PlainTextInput
            id="cap-cb-name"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.name}
            onChange={(e) => commit({ ...state, name: e.target.value })}
            name="capCbName"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_required}
            onChange={(e) => commit({ ...state, is_required: e.target.checked })}
            name="capCbIsRequired"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.formFieldIsRequired')}</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_enabled}
            onChange={(e) => commit({ ...state, is_enabled: e.target.checked })}
            name="capCbIsEnabled"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.templateFieldIsEnabled')}</span>
        </label>
      </div>

      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.formSectionConditionOptions')}</h3>
        <p className="text-xs text-gray-500">{t('capacityAssessment.admin.formConditionOptionsHint')}</p>
        <div className="space-y-3">
          {state.optionRows.map((row, idx) => (
            <div key={idx} className="rounded-md border border-gray-100 p-3 space-y-2 bg-gray-50/80">
              <div>
                <label className="text-xs font-medium text-gray-700">{t('capacityAssessment.admin.formOptionKey')}</label>
                <PlainTextInput
                  className={`${CAP_FORM_INPUT_CLASS} mt-0.5`}
                  value={row.key}
                  onChange={(e) => {
                    const next = state.optionRows.slice();
                    next[idx] = { ...row, key: e.target.value };
                    commit({ ...state, optionRows: next });
                  }}
                  name={`capCbOptKey-${idx}`}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700">{t('capacityAssessment.admin.formOptionLabel')}</label>
                <PlainTextInput
                  className={`${CAP_FORM_INPUT_CLASS} mt-0.5`}
                  value={row.label}
                  onChange={(e) => {
                    const next = state.optionRows.slice();
                    next[idx] = { ...row, label: e.target.value };
                    commit({ ...state, optionRows: next });
                  }}
                  name={`capCbOptLabel-${idx}`}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700">{t('capacityAssessment.admin.formOptionDescription')}</label>
                <textarea
                  className={`${CAP_FORM_TEXTAREA_CLASS} mt-0.5 min-h-[64px]`}
                  value={row.description}
                  onChange={(e) => {
                    const next = state.optionRows.slice();
                    next[idx] = { ...row, description: e.target.value };
                    commit({ ...state, optionRows: next });
                  }}
                  rows={2}
                  name={`capCbOptDesc-${idx}`}
                />
              </div>
              <UiButton
                type="button"
                className="text-xs text-red-700 border border-red-200 rounded px-2 py-1 hover:bg-red-50"
                onClick={() => {
                  const next = state.optionRows.filter((_, i) => i !== idx);
                  commit({ ...state, optionRows: next.length > 0 ? next : [{ key: '', label: '', description: '', extra: {} }] });
                }}
              >
                {t('capacityAssessment.admin.formRemoveRow')}
              </UiButton>
            </div>
          ))}
          <UiButton
            type="button"
            className="text-sm text-blue-700 border border-blue-200 rounded-md px-3 py-1.5 hover:bg-blue-50"
            onClick={() =>
              commit({
                ...state,
                optionRows: [...state.optionRows, { key: '', label: '', description: '', extra: {} }],
              })
            }
          >
            {t('capacityAssessment.admin.formAddRow')}
          </UiButton>
        </div>
      </div>

      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.formDefaultOptionKey')}</h3>
        <p className="text-xs text-gray-500">{t('capacityAssessment.admin.formDefaultOptionKeyHint')}</p>
        <div className="mt-1">
          <ComboBox
            inputId={defaultOptionComboId}
            value={state.default_option_key}
            onChange={(v) => commit({ ...state, default_option_key: v })}
            options={defaultKeyOptions}
            selectedOptionValue={state.default_option_key}
            allowCustom
            portalList
            placeholder={t('capacityAssessment.admin.formDefaultOptionNone')}
            className="w-full max-w-md"
            name="capCbDefaultKey"
            emptyMessage={t('capacityAssessment.admin.formDefaultOptionComboEmpty')}
          />
        </div>
        {defaultKeyMismatch ? (
          <p className="text-xs text-amber-800 mt-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5">
            {t('capacityAssessment.admin.formDefaultOptionKeyMismatch')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

// --- calculation-rules ---

const CR_OWNED = new Set([
  'id',
  'name',
  'condition_branch_id',
  'branch_option_key',
  'included_app_service_ids',
  'included_component_ids',
  'overrides',
  'is_enabled',
  'created_at',
  'updated_at',
]);

function CalculationRuleForm({ initialJsonText, onChange }: { initialJsonText: string; onChange: (s: string) => void }) {
  const { t } = useLanguage();
  const crAppSelectId = useId();
  const crCompSelectId = useId();
  const crBranchComboId = useId();
  const crOptionKeyComboId = useId();
  const { appItems, compItems, branchItems, loading: catalogLoading, error: catalogError } =
    useCapacityResourceCatalogs();
  const [templatesList, setTemplatesList] = useState<Array<Record<string, unknown>>>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setTemplatesLoading(true);
      try {
        const res = await api.getCapacityAssessmentAdminTemplatesFull();
        if (!cancelled) setTemplatesList(res.templates ?? []);
      } catch {
        if (!cancelled) setTemplatesList([]);
      } finally {
        if (!cancelled) setTemplatesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const [state, setState] = useState(() => {
    try {
      const row = JSON.parse(initialJsonText || '{}') as Record<string, unknown>;
      const { preserved, core } = splitPreserved(row, CR_OWNED);
      return {
        preserved,
        name: typeof core.name === 'string' ? core.name : '',
        condition_branch_id: core.condition_branch_id != null ? String(core.condition_branch_id) : '',
        branch_option_key: typeof core.branch_option_key === 'string' ? core.branch_option_key : '',
        included_app_service_ids: parseIdListUnknownToStringArray(core.included_app_service_ids),
        included_component_ids: parseIdListUnknownToStringArray(core.included_component_ids),
        overrides: core.overrides,
        is_enabled: core.is_enabled !== false,
        idDisplay: core.id != null ? String(core.id) : '',
        createdAtDisplay: core.created_at != null ? String(core.created_at) : '',
        updatedAtDisplay: core.updated_at != null ? String(core.updated_at) : '',
      };
    } catch {
      return {
        preserved: {} as Record<string, unknown>,
        name: '',
        condition_branch_id: '',
        branch_option_key: '',
        included_app_service_ids: [] as string[],
        included_component_ids: [] as string[],
        overrides: null as unknown,
        is_enabled: true,
        idDisplay: '',
        createdAtDisplay: '',
        updatedAtDisplay: '',
      };
    }
  });

  const commit = useCallback(
    (next: typeof state) => {
      setState(next);
      const appIds = idStringArrayToPayload(next.included_app_service_ids);
      const compIds = idStringArrayToPayload(next.included_component_ids);
      const out: Record<string, unknown> = {
        ...next.preserved,
        name: next.name.trim(),
        condition_branch_id: next.condition_branch_id.trim(),
        branch_option_key: next.branch_option_key.trim(),
        included_app_service_ids: appIds.length === 0 ? null : appIds,
        included_component_ids: compIds.length === 0 ? null : compIds,
        overrides: next.overrides,
        is_enabled: next.is_enabled,
      };
      if (next.idDisplay.trim() !== '') out.id = next.idDisplay;
      if (next.createdAtDisplay.trim() !== '') out.created_at = next.createdAtDisplay;
      if (next.updatedAtDisplay.trim() !== '') out.updated_at = next.updatedAtDisplay;
      onChange(emit(out));
    },
    [onChange],
  );

  const branchComboOptions = useMemo(() => {
    const base = branchItems.map((b) => ({
      value: b.id,
      label: b.label,
      meta: `${b.code} · Id ${b.id}`,
    }));
    const sel = state.condition_branch_id.trim();
    if (sel && !branchItems.some((b) => b.id === sel)) {
      base.push({
        value: sel,
        label: t('capacityAssessment.admin.calculationRuleUnknownBranchId').replace('{id}', sel),
        meta: '',
      });
    }
    return base;
  }, [branchItems, state.condition_branch_id, t]);

  const selectedBranch = useMemo(
    () => branchItems.find((b) => b.id === state.condition_branch_id.trim()),
    [branchItems, state.condition_branch_id],
  );

  const branchOptionKeyOptions = useMemo(
    () => optionKeysFromBranchOptions(selectedBranch?.options),
    [selectedBranch],
  );

  const branchCodeForRule = selectedBranch?.code?.trim() ?? '';
  const templatesCoveringBranch = useMemo(() => {
    if (!branchCodeForRule || templatesList.length === 0) return [];
    return templatesList.filter((row) => {
      const codes = parseConditionOrderCodesFromUnknown(row.condition_order);
      return codes.includes(branchCodeForRule);
    });
  }, [templatesList, branchCodeForRule]);

  return (
    <div className="space-y-4 max-h-[min(70vh,560px)] overflow-y-auto pr-1 -mr-1">
      <div className="rounded-lg border border-blue-100 bg-blue-50/90 px-4 py-3 text-sm text-blue-950">
        <p className="font-medium text-blue-900">{t('capacityAssessment.admin.calculationRuleHelpTitle')}</p>
        <ol className="mt-2 list-decimal list-inside space-y-1 text-xs text-blue-900/90 leading-relaxed">
          <li>{t('capacityAssessment.admin.calculationRuleHelpLine1')}</li>
          <li>{t('capacityAssessment.admin.calculationRuleHelpLine2')}</li>
          <li>{t('capacityAssessment.admin.calculationRuleHelpLine3')}</li>
        </ol>
      </div>
      {selectedBranch && !templatesLoading && branchCodeForRule ? (
        templatesCoveringBranch.length === 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <p className="font-medium text-amber-900">{t('capacityAssessment.admin.calculationRuleCoverageWarningTitle')}</p>
            <p className="mt-1 text-xs text-amber-900/95 leading-relaxed">
              {t('capacityAssessment.admin.calculationRuleCoverageWarningBody').replace('{{code}}', branchCodeForRule)}
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
            <p className="font-medium text-indigo-900">{t('capacityAssessment.admin.calculationRuleCoverageOkTitle')}</p>
            <ul className="mt-2 list-disc list-inside space-y-1 text-xs text-indigo-900/95">
              {templatesCoveringBranch.map((row) => (
                <li key={String(row.id ?? row.code ?? '')}>
                  <span className="font-mono">{String(row.code ?? '')}</span>
                  {row.name != null ? ` — ${String(row.name)}` : null}
                </li>
              ))}
            </ul>
          </div>
        )
      ) : null}
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBasic')}</h3>
        <MetaFields
          idDisplay={state.idDisplay}
          createdAtDisplay={state.createdAtDisplay}
          updatedAtDisplay={state.updatedAtDisplay}
        />
        <div>
          <label className={LABEL} htmlFor="cap-cr-name">
            {t('capacityAssessment.admin.templateFieldName')}
          </label>
          <PlainTextInput
            id="cap-cr-name"
            className={`${CAP_FORM_INPUT_CLASS} mt-1`}
            value={state.name}
            onChange={(e) => commit({ ...state, name: e.target.value })}
            name="capCrName"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor={crBranchComboId}>
            {t('capacityAssessment.admin.formFieldConditionBranchId')}
          </label>
          <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.formFieldConditionBranchIdHint')}</p>
          <div className="mt-1 max-w-xl">
            <ComboBox
              inputId={crBranchComboId}
              value={state.condition_branch_id}
              onChange={(v) => {
                const id = String(v ?? '').trim();
                const prev = state.condition_branch_id.trim();
                commit({
                  ...state,
                  condition_branch_id: id,
                  branch_option_key: id === prev ? state.branch_option_key : '',
                });
              }}
              options={branchComboOptions}
              selectedOptionValue={state.condition_branch_id.trim()}
              allowCustom={false}
              displaySelectedOptionLabel
              disabled={catalogLoading || catalogError}
              placeholder={t('capacityAssessment.admin.calculationRulePickBranchPlaceholder')}
              portalList
              emptyMessage={t('capacityAssessment.admin.calculationRuleNoBranches')}
              className="w-full"
              name="capCrBranchId"
            />
          </div>
        </div>
        <div>
          <label className={LABEL} htmlFor={crOptionKeyComboId}>
            {t('capacityAssessment.admin.formFieldBranchOptionKey')}
          </label>
          <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.formFieldBranchOptionKeyHint')}</p>
          <div className="mt-1 max-w-xl">
            <ComboBox
              inputId={crOptionKeyComboId}
              value={state.branch_option_key}
              onChange={(v) => commit({ ...state, branch_option_key: String(v ?? '') })}
              options={branchOptionKeyOptions}
              selectedOptionValue={state.branch_option_key.trim()}
              allowCustom
              disabled={!selectedBranch || catalogLoading}
              placeholder={t('capacityAssessment.admin.calculationRulePickOptionKeyPlaceholder')}
              portalList
              emptyMessage={t('capacityAssessment.admin.calculationRuleNoOptionKeys')}
              className="w-full"
              name="capCrBranchOptionKey"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          {/* eslint-disable-next-line no-restricted-syntax -- boolean field; no Checkbox uicontrol */}
          <input
            type="checkbox"
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={state.is_enabled}
            onChange={(e) => commit({ ...state, is_enabled: e.target.checked })}
            name="capCrIsEnabled"
          />
          <span className="text-sm text-gray-800">{t('capacityAssessment.admin.templateFieldIsEnabled')}</span>
        </label>
      </div>
      <div className={SECTION}>
        <h3 className="text-sm font-semibold text-gray-900">{t('capacityAssessment.admin.jsonSectionBase')}</h3>
        <div>
          <label className={LABEL} htmlFor={crAppSelectId}>
            {t('capacityAssessment.admin.formFieldIncludedAppServiceIds')}
          </label>
          <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.formFieldIncludedAppServiceIdsHint')}</p>
          <div className="mt-1">
            <CapacityResourceIdMultiSelect
              inputId={crAppSelectId}
              items={appItems}
              selectedIds={state.included_app_service_ids}
              onChange={(ids) => commit({ ...state, included_app_service_ids: ids })}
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
          <label className={LABEL} htmlFor={crCompSelectId}>
            {t('capacityAssessment.admin.formFieldIncludedComponentIds')}
          </label>
          <p className="text-xs text-gray-500 mt-0.5">{t('capacityAssessment.admin.formFieldIncludedComponentIdsHint')}</p>
          <div className="mt-1">
            <CapacityResourceIdMultiSelect
              inputId={crCompSelectId}
              items={compItems}
              selectedIds={state.included_component_ids}
              onChange={(ids) => commit({ ...state, included_component_ids: ids })}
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
      <div className={SECTION}>
        <JsonObjectOrFallbackEditor
          titleKey="capacityAssessment.admin.formSectionOverrides"
          hintKey="capacityAssessment.admin.formOverridesHint"
          rawFallbackLabelKey="capacityAssessment.admin.formNonObjectJsonFallback"
          value={state.overrides}
          onChange={(v) => commit({ ...state, overrides: v })}
        />
      </div>
    </div>
  );
}

const CapacityAssessmentCollectionFormEditor: React.FC<CapacityAssessmentCollectionFormEditorProps> = ({
  entity,
  initialJsonText,
  onChange,
}) => {
  switch (entity) {
    case 'resource-specs':
      return <ResourceSpecForm initialJsonText={initialJsonText} onChange={onChange} />;
    case 'app-services':
      return <AppServiceForm initialJsonText={initialJsonText} onChange={onChange} />;
    case 'component-types':
      return <ComponentTypeForm initialJsonText={initialJsonText} onChange={onChange} />;
    case 'condition-branches':
      return <ConditionBranchForm initialJsonText={initialJsonText} onChange={onChange} />;
    case 'calculation-rules':
      return <CalculationRuleForm initialJsonText={initialJsonText} onChange={onChange} />;
    default:
      return null;
  }
};

export default CapacityAssessmentCollectionFormEditor;
