import { useEffect, useState } from 'react';
import { Calculator, Loader2 } from 'lucide-react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useNotification } from '../../../contexts/useNotification';
import { useLanguage } from '../../../contexts/useLanguage';

interface EvaluationResult {
  configVersion: number;
  resultVersion: number;
  groups: Array<{
    id: string;
    title: string;
    rows: Array<Record<string, unknown>>;
  }>;
  meta: Record<string, unknown>;
}

interface CapacityTemplate {
  id: string;
  code: string;
  name: string;
  description?: string;
  condition_order?: Array<{
    code: string;
    label: string;
    is_required: boolean;
    options: Array<{ key: string; label: string }>;
  }>;
}

export default function CapacityEvaluator() {
  const [templates, setTemplates] = useState<CapacityTemplate[]>([]);
  const [selectedTemplateCode, setSelectedTemplateCode] = useState<string>('');
  const [isPoc, setIsPoc] = useState(false);
  const [userCount, setUserCount] = useState<number>(100);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const { showNotification } = useNotification();
  const { t } = useLanguage();

  useEffect(() => {
    loadTemplates();
  }, []);

  async function loadTemplates() {
    try {
      const data = await deliveryCenterApi.getCapacityTemplates();
      const tmpls = Array.isArray(data) ? data : [];
      setTemplates(tmpls);
      if (tmpls.length > 0) {
        setSelectedTemplateCode(tmpls[0].code || tmpls[0].id);
      }
    } catch {
      setTemplates([]);
    }
  }

  const selectedTemplate = templates.find(t => (t.code || t.id) === selectedTemplateCode);
  const conditionOrder = selectedTemplate?.condition_order || [];

  function handleTemplateChange(code: string) {
    setSelectedTemplateCode(code);
    setChoices({});
    setResult(null);
  }

  async function handleEvaluate() {
    if (!selectedTemplateCode) {
      showNotification(t('deliveryCenter.ops.selectTemplate'), 'warning');
      return;
    }
    if (!isPoc && (!userCount || userCount < 1)) {
      showNotification(t('deliveryCenter.ops.enterUserCount'), 'warning');
      return;
    }
    setLoading(true);
    try {
      const data = await deliveryCenterApi.evaluateCapacity(selectedTemplateCode, {
        isPoc,
        userCount: isPoc ? undefined : userCount,
        choices,
      });
      setResult(data);
    } catch (e: any) {
      showNotification(e?.message || t('deliveryCenter.error'), 'error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
          <Calculator size={14} />
          {t('deliveryCenter.ops.capacityEvaluation')}
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 评估模板 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.ops.template')}</label>
            <select
              value={selectedTemplateCode}
              onChange={e => handleTemplateChange(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {templates.map(tmpl => (
                <option key={tmpl.id || tmpl.code} value={tmpl.code || tmpl.id}>
                  {tmpl.name || tmpl.code}
                </option>
              ))}
            </select>
          </div>

          {/* 用户数量 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.ops.userCount')}</label>
            <input
              type="number"
              value={userCount}
              onChange={e => setUserCount(Number(e.target.value))}
              disabled={isPoc}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
              min={1}
            />
          </div>

          {/* POC 开关 */}
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isPoc}
                onChange={e => setIsPoc(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-blue-600"
              />
              <span className="text-sm text-gray-700">POC 模式</span>
            </label>
          </div>
        </div>

        {/* 部署选项 - 从 API 获取 */}
        {!isPoc && conditionOrder.length > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {conditionOrder.map((branch) => (
                <div key={branch.code}>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {branch.label}
                    {branch.is_required && <span className="text-red-500 ml-0.5">*</span>}
                  </label>
                  <select
                    value={choices[branch.code] || ''}
                    onChange={e => setChoices(prev => ({ ...prev, [branch.code]: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">请选择</option>
                    {branch.options.map((opt: any) => (
                      <option key={opt.key} value={opt.key}>{opt.key}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 评估按钮 */}
        <div className="mt-4 flex justify-end">
          <button
            onClick={handleEvaluate}
            disabled={loading}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium inline-flex items-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Calculator size={16} />}
            {t('deliveryCenter.ops.evaluate')}
          </button>
        </div>
      </div>

      {/* 评估结果 */}
      {result && (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
            {t('deliveryCenter.ops.evaluationResult')}
          </h3>

          <div className="space-y-4">
            {result.groups.map(group => (
              <div key={group.id} className="border border-gray-100 rounded-lg overflow-hidden">
                <div className="bg-gray-50 px-4 py-2 font-medium text-sm text-gray-700 border-b border-gray-100">
                  {group.title}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        {group.rows[0] && Object.keys(group.rows[0]).map(key => (
                          <th key={key} className="px-4 py-2 text-left font-medium">{key}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {group.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-gray-50">
                          {Object.values(row).map((val, vidx) => (
                            <td key={vidx} className="px-4 py-2 text-gray-700">
                              {val != null ? String(val) : '-'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
