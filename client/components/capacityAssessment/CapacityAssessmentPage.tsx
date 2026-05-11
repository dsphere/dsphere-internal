import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Gauge } from 'lucide-react';
import { TabSelector, type TabOption } from '@/components/uicontrols';
import StandardMainPage from '../uicontrols/StandardMainPage';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import {
  canAccessCapacityAssessmentRulesAdmin,
  canAccessCapacityAssessmentUserRoutes,
} from '../../utils/accessControl';
import CapacityAssessmentAdminForbidden from './CapacityAssessmentAdminForbidden';
import CapacityAssessmentAdminPage from './CapacityAssessmentAdminPage';
import CapacityAssessmentEmptyResultPlaceholder from './CapacityAssessmentEmptyResultPlaceholder';
import CapacityAssessmentEvaluateForm from './CapacityAssessmentEvaluateForm';
import CapacityAssessmentResultPanel from './CapacityAssessmentResultPanel';
import CapacityAssessmentSaveSnapshotModal from './CapacityAssessmentSaveSnapshotModal';
import CapacityAssessmentSavedSnapshotsTab from './CapacityAssessmentSavedSnapshotsTab';
import type {
  CapacityAssessmentConditionBranch,
  CapacityAssessmentEvaluateResult,
  CapacityAssessmentTemplateRow,
} from './capacityAssessmentTypes';

function buildChoicesPayload(
  branches: CapacityAssessmentConditionBranch[],
  values: Record<string, string>,
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const b of branches) {
    const v = values[b.code];
    if (v != null && String(v).trim() !== '') {
      out[b.code] = String(v).trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const CapacityAssessmentPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showNotification, showApiError } = useNotification();
  const canUseAssessment = canAccessCapacityAssessmentUserRoutes(user);
  const canUseRules = canAccessCapacityAssessmentRulesAdmin(user);
  const rulesOnlyUser = !canUseAssessment && canUseRules;
  const urlTab = searchParams.get('tab');
  const rulesForbidden = urlTab === 'rules' && canUseAssessment && !canUseRules;
  const showMainTabSelector = canUseAssessment && !rulesForbidden && !rulesOnlyUser;
  const effectiveMainTab: 'assessment' | 'saved' | 'rules' | 'rulesForbidden' = rulesForbidden
    ? 'rulesForbidden'
    : rulesOnlyUser || (urlTab === 'rules' && canUseRules)
      ? 'rules'
      : urlTab === 'saved' && canUseAssessment
        ? 'saved'
        : 'assessment';
  const [templates, setTemplates] = useState<CapacityAssessmentTemplateRow[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templateCode, setTemplateCode] = useState('');
  const [isPoc, setIsPoc] = useState(false);
  const [userCount, setUserCount] = useState('8000');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CapacityAssessmentEvaluateResult | null>(null);
  const [userCountInvalid, setUserCountInvalid] = useState(false);
  const [loadingTemplateDetail, setLoadingTemplateDetail] = useState(false);
  const [conditionBranches, setConditionBranches] = useState<CapacityAssessmentConditionBranch[]>([]);
  const [choiceValues, setChoiceValues] = useState<Record<string, string>>({});
  const userCountInputId = useId();
  const resultSectionRef = useRef<HTMLDivElement>(null);
  const hydratedQueryRef = useRef(false);
  const [saveSnapshotOpen, setSaveSnapshotOpen] = useState(false);

  const loadTemplates = useCallback(async () => {
    if (!canUseAssessment) return;
    setLoadingTemplates(true);
    try {
      const res = await api.getCapacityAssessmentTemplates();
      const list = res?.templates ?? [];
      setTemplates(list);
      const def = list.find((x: CapacityAssessmentTemplateRow) => x.is_default) || list[0];
      if (def?.code) setTemplateCode(def.code);
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.loadTemplatesError'));
    } finally {
      setLoadingTemplates(false);
    }
  }, [canUseAssessment, showApiError, t]);

  useEffect(() => {
    if (!canUseAssessment) {
      setLoadingTemplates(false);
      return;
    }
    void loadTemplates();
  }, [canUseAssessment, loadTemplates]);

  /** One-shot: `?template=`, `?poc=`, `?userCount=` or `?users=` (deep links / Deployment 跳转). */
  useEffect(() => {
    if (!canUseAssessment) return;
    if (loadingTemplates || hydratedQueryRef.current) return;
    if (templates.length === 0) return;
    const tpl = searchParams.get('template')?.trim();
    if (tpl && templates.some((x) => x.code === tpl)) {
      setTemplateCode(tpl);
    }
    const poc = searchParams.get('poc')?.trim().toLowerCase();
    if (poc === '1' || poc === 'true' || poc === 'yes') setIsPoc(true);
    if (poc === '0' || poc === 'false' || poc === 'no') setIsPoc(false);
    const ucRaw = searchParams.get('userCount') ?? searchParams.get('users');
    if (ucRaw != null && String(ucRaw).trim() !== '') {
      const n = Number.parseInt(String(ucRaw).trim(), 10);
      if (Number.isFinite(n) && n >= 1) setUserCount(String(n));
    }
    hydratedQueryRef.current = true;
  }, [canUseAssessment, loadingTemplates, templates, searchParams]);

  const selectedTemplate = useMemo(
    () => templates.find((x) => x.code === templateCode) || null,
    [templates, templateCode],
  );

  useEffect(() => {
    if (!selectedTemplate?.id) {
      setConditionBranches([]);
      setChoiceValues({});
      setLoadingTemplateDetail(false);
      return;
    }
    let cancelled = false;
    setLoadingTemplateDetail(true);
    void api
      .getCapacityAssessmentTemplate(selectedTemplate.id)
      .then((detail) => {
        if (cancelled) return;
        const branches = Array.isArray(detail.conditionBranches) ? detail.conditionBranches : [];
        setConditionBranches(branches);
        const init: Record<string, string> = {};
        for (const b of branches) {
          if (b.default_option_key) init[b.code] = String(b.default_option_key);
        }
        setChoiceValues(init);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setConditionBranches([]);
        setChoiceValues({});
        showApiError(e, t('capacityAssessment.loadTemplateDetailError'));
      })
      .finally(() => {
        if (!cancelled) setLoadingTemplateDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTemplate?.id, showApiError, t]);

  const templateOptions = useMemo(
    () => templates.map((tm) => ({ value: tm.code, label: `${tm.name} (${tm.code})` })),
    [templates],
  );

  const deploymentTabs: TabOption[] = useMemo(
    () => [
      { id: 'poc', label: t('capacityAssessment.isPocYes') },
      { id: 'prod', label: t('capacityAssessment.isPocNo') },
    ],
    [t],
  );

  const mainTabs: TabOption[] = useMemo(() => {
    if (!canUseAssessment) return [];
    const tabs: TabOption[] = [
      { id: 'assessment', label: t('capacityAssessment.mainTabAssessment') },
      { id: 'saved', label: t('capacityAssessment.mainTabSaved') },
    ];
    if (canUseRules) {
      tabs.push({ id: 'rules', label: t('capacityAssessment.mainTabRules') });
    }
    return tabs;
  }, [canUseAssessment, canUseRules, t]);

  const evaluateInputForSave = useMemo(() => {
    if (isPoc) return { isPoc: true as const };
    const uc = Number.parseInt(String(userCount).trim(), 10);
    const choicesPart =
      conditionBranches.length > 0 ? buildChoicesPayload(conditionBranches, choiceValues) : undefined;
    return {
      isPoc: false as const,
      userCount: Number.isFinite(uc) && uc >= 1 ? uc : 8000,
      ...(choicesPart ? { choices: choicesPart } : {}),
    };
  }, [isPoc, userCount, conditionBranches, choiceValues]);

  const onMainTabChange = useCallback(
    (id: string) => {
      const next = new URLSearchParams(searchParams);
      if (id === 'rules') next.set('tab', 'rules');
      else if (id === 'saved') next.set('tab', 'saved');
      else next.delete('tab');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    if (!rulesOnlyUser) return;
    if (searchParams.get('tab') === 'rules') return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'rules');
    setSearchParams(next, { replace: true });
  }, [rulesOnlyUser, searchParams, setSearchParams]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateCode.trim()) {
      showNotification(t('capacityAssessment.selectTemplateRequired'), 'warning');
      return;
    }
    const uc = Number.parseInt(String(userCount).trim(), 10);
    if (!isPoc && (!Number.isFinite(uc) || uc < 1)) {
      setUserCountInvalid(true);
      showNotification(t('capacityAssessment.userCountHint'), 'warning');
      return;
    }
    setUserCountInvalid(false);
    setSubmitting(true);
    setResult(null);
    try {
      const choicesPart =
        !isPoc && conditionBranches.length > 0 ? buildChoicesPayload(conditionBranches, choiceValues) : undefined;
      const body = {
        templateCode: templateCode.trim(),
        input: isPoc
          ? { isPoc: true }
          : {
              isPoc: false,
              userCount: uc,
              ...(choicesPart ? { choices: choicesPart } : {}),
            },
      };
      const res = await api.capacityAssessmentEvaluate(body);
      setResult(res as CapacityAssessmentEvaluateResult);
    } catch (err: unknown) {
      const code = (err as { data?: { code?: string } })?.data?.code;
      if (code === 'CAP_TEMPLATE_INVALID') {
        showNotification(t('capacityAssessment.errorCode.CAP_TEMPLATE_INVALID'), 'error');
      } else if (code === 'CAP_INPUT_USER_COUNT') {
        showNotification(t('capacityAssessment.errorCode.CAP_INPUT_USER_COUNT'), 'error');
      } else if (code === 'CAP_CHOICES_INCOMPLETE') {
        showNotification(t('capacityAssessment.errorCode.CAP_CHOICES_INCOMPLETE'), 'error');
      } else if (code === 'CAP_CHOICES_UNKNOWN_KEY') {
        showNotification(t('capacityAssessment.errorCode.CAP_CHOICES_UNKNOWN_KEY'), 'error');
      } else if (code === 'CAP_CHOICE_INVALID') {
        showNotification(t('capacityAssessment.errorCode.CAP_CHOICE_INVALID'), 'error');
      } else if (code === 'CAP_CONDITION_BRANCH_INVALID') {
        showNotification(t('capacityAssessment.errorCode.CAP_CONDITION_BRANCH_INVALID'), 'error');
      } else {
        showApiError(err, t('capacityAssessment.evaluateFailed'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!result) return;
    const id = window.requestAnimationFrame(() => {
      resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(id);
  }, [result]);

  const templateDisplayName = selectedTemplate?.name ?? String(result?.meta?.templateCode ?? '');

  const tabSelectorActive =
    effectiveMainTab === 'rules' ? 'rules' : effectiveMainTab === 'saved' ? 'saved' : 'assessment';
  const subtitleKey =
    effectiveMainTab === 'rules' ? 'capacityAssessment.admin.pageSubtitle' : 'capacityAssessment.pageSubtitle';

  return (
    <StandardMainPage
      pageIcon={<Gauge className="text-indigo-600" size={22} />}
      title={t('capacityAssessment.pageTitle')}
      subtitle={t(subtitleKey)}
      topRightTabSelector={
        showMainTabSelector && mainTabs.length > 0 ? (
          <TabSelector tabs={mainTabs} activeTab={tabSelectorActive} onTabChange={onMainTabChange} />
        ) : null
      }
    >
      <div className="p-5 space-y-6">
        {effectiveMainTab === 'rulesForbidden' ? (
          <CapacityAssessmentAdminForbidden embedded />
        ) : effectiveMainTab === 'rules' ? (
          <CapacityAssessmentAdminPage embedded />
        ) : effectiveMainTab === 'saved' ? (
          <CapacityAssessmentSavedSnapshotsTab />
        ) : (
          <>
            <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
              <CapacityAssessmentEvaluateForm
                loadingTemplates={loadingTemplates}
                templates={templates}
                templateCode={templateCode}
                onTemplateCodeChange={setTemplateCode}
                templateOptions={templateOptions}
                selectedTemplate={selectedTemplate}
                loadingTemplateDetail={loadingTemplateDetail}
                conditionBranches={conditionBranches}
                choiceValues={choiceValues}
                onChoiceChange={(branchCode, optionKey) =>
                  setChoiceValues((prev) => ({ ...prev, [branchCode]: optionKey }))
                }
                isPoc={isPoc}
                onIsPocChange={setIsPoc}
                userCount={userCount}
                onUserCountChange={setUserCount}
                userCountInvalid={userCountInvalid}
                onClearUserCountInvalid={() => setUserCountInvalid(false)}
                userCountInputId={userCountInputId}
                deploymentTabs={deploymentTabs}
                submitting={submitting}
                onSubmit={onSubmit}
              />
            </div>

            {!result && !loadingTemplates && templates.length > 0 ? <CapacityAssessmentEmptyResultPlaceholder /> : null}

            {result ? (
              <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                <CapacityAssessmentResultPanel
                  result={result}
                  templateDisplayName={templateDisplayName}
                  resultSectionRef={resultSectionRef}
                  onClearResult={() => setResult(null)}
                  onSaveSnapshot={() => setSaveSnapshotOpen(true)}
                />
              </div>
            ) : null}
          </>
        )}
      </div>

      {canUseAssessment ? (
        <CapacityAssessmentSaveSnapshotModal
          isOpen={saveSnapshotOpen}
          onClose={() => setSaveSnapshotOpen(false)}
          templateCode={templateCode}
          input={evaluateInputForSave}
        />
      ) : null}
    </StandardMainPage>
  );
};

export default CapacityAssessmentPage;
