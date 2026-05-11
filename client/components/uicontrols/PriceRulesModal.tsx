
import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X, Save, Percent, ShieldCheck, Award, User, Layers, Plus, Trash2, ArrowRight, Clock } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';

interface PriceRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface TieredRule {
  min: number;
  max: number | null;
  discount: number;
}

const PriceRulesModal: React.FC<PriceRulesModalProps> = ({ isOpen, onClose }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [searchParams, setSearchParams] = useSearchParams();
  
  const activeTab = (searchParams.get('priceTab') as 'AGENT' | 'TIERED' | 'ONETIME') || 'AGENT';
  
  const setActiveTab = (tab: 'AGENT' | 'TIERED' | 'ONETIME') => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('priceTab', tab);
      return newParams;
    }, { replace: true });
  };

  // Agent Rules State (Rates % of Base)
  const [agentRules, setAgentRules] = useState<Record<string, number>>({
    Diamond: 60,
    Gold: 75,
    Silver: 90,
    Personal: 100
  });

  // Tiered Rules State (Rates % of Base)
  const [tieredRules, setTieredRules] = useState<TieredRule[]>([
    { min: 1, max: 10, discount: 100 },
    { min: 11, max: 50, discount: 95 },
    { min: 51, max: null, discount: 90 }
  ]);

  // One Time Rules State
  const [oneTimeRules, setOneTimeRules] = useState({
    firstYearMultiplier: 3,
    secondYearMaintenance: 20
  });

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadRules();
    }
  }, [isOpen]);

  const loadRules = async () => {
    setLoading(true);
    try {
      const rules = await api.getPriceRules();

      if (rules.agentRules && Object.keys(rules.agentRules).length > 0) {
        setAgentRules(rules.agentRules);
      }

      if (rules.tieredRules && Array.isArray(rules.tieredRules) && rules.tieredRules.length > 0) {
        setTieredRules(rules.tieredRules);
      }

      if (rules.oneTimeRules) {
        setOneTimeRules(prev => ({ ...prev, ...rules.oneTimeRules }));
      }
    } catch (error) {
      console.error('Failed to load rules', error);
      showNotification(t('price.config.error.load'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAgentRuleChange = (level: string, value: string) => {
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue >= 0 && numValue <= 100) {
      setAgentRules(prev => ({ ...prev, [level]: numValue }));
    }
  };

  const handleOneTimeRuleChange = (field: 'firstYearMultiplier' | 'secondYearMaintenance', value: string) => {
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue >= 0) {
      setOneTimeRules(prev => ({ ...prev, [field]: numValue }));
    }
  };

  const handleTierChange = (index: number, field: keyof TieredRule, value: string) => {
    const newRules = [...tieredRules];
    if (value === '' && field === 'max') {
      newRules[index].max = null;
    } else {
      const num = parseFloat(value);
      if (!isNaN(num) && num >= 0) {
        newRules[index] = { ...newRules[index], [field]: num };
      }
    }
    setTieredRules(newRules);
  };

  const addTier = () => {
    const lastMax = tieredRules.length > 0 ? tieredRules[tieredRules.length - 1].max : 0;
    const newMin = lastMax ? lastMax + 1 : (tieredRules.length * 10 + 1);
    setTieredRules([...tieredRules, { min: newMin, max: null, discount: 100 }]);
  };

  const removeTier = (index: number) => {
    setTieredRules(tieredRules.filter((_, i) => i !== index));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.savePriceRules({
        agentRules,
        tieredRules,
        oneTimeRules
      });
      showNotification(t('price.config.success.save'), 'success');
      onClose();
    } catch (error) {
      console.error(error);
      showNotification(t('settings.error'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const getIcon = (level: string) => {
    switch (level) {
      case 'Diamond': return <Award className="text-cyan-500" size={20} />;
      case 'Gold': return <Award className="text-amber-500" size={20} />;
      case 'Silver': return <ShieldCheck className="text-slate-400" size={20} />;
      default: return <User className="text-blue-500" size={20} />;
    }
  };

  const getColor = (level: string) => {
    switch (level) {
      case 'Diamond': return 'bg-cyan-50 border-cyan-100 text-cyan-900';
      case 'Gold': return 'bg-amber-50 border-amber-100 text-amber-900';
      case 'Silver': return 'bg-slate-50 border-slate-100 text-slate-900';
      default: return 'bg-blue-50 border-blue-100 text-blue-900';
    }
  };

  const getAgentLabel = (level: string) => {
    const keyMap: Record<string, string> = {
      'Diamond': 'price.config.agent.diamond',
      'Gold': 'price.config.agent.gold',
      'Silver': 'price.config.agent.silver',
      'Personal': 'price.config.agent.personal'
    };
    return t(keyMap[level] || 'price.config.agent.personal');
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 w-full md:w-[750px] bg-white shadow-2xl z-50 transform transition-transform animate-slide-in flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-blue-700 flex justify-between items-center">
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <Percent className="text-white" size={24} />
            {t('price.config.title')}
          </h3>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/20 text-white transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 px-6">
          <button
            onClick={() => setActiveTab('AGENT')}
            className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'AGENT' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            <User size={16} /> {t('price.config.tab.agent')}
          </button>
          <button
            onClick={() => setActiveTab('TIERED')}
            className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'TIERED' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            <Layers size={16} /> {t('price.config.tab.tiered')}
          </button>
          <button
            onClick={() => setActiveTab('ONETIME')}
            className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'ONETIME' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            <Clock size={16} /> {t('price.config.tab.onetime')}
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto bg-white p-6">

          {/* AGENT RULES TAB */}
          {activeTab === 'AGENT' && (
            <div className="animate-fade-in space-y-4">
              <p className="text-sm text-gray-500 mb-4" dangerouslySetInnerHTML={{ __html: t('price.config.agent.description') }} />
              <p className="text-sm text-gray-500 mb-4">
                <em>{t('price.config.agent.note')}</em>
              </p>
              {['Diamond', 'Gold', 'Silver', 'Personal'].map((level) => (
                <div key={level} className={`p-4 rounded-xl border ${getColor(level)} flex items-center justify-between`}>
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white rounded-full shadow-sm">
                      {getIcon(level)}
                    </div>
                    <div>
                      <h4 className="font-bold text-sm">{getAgentLabel(level)}</h4>
                      <p className="text-xs opacity-70">{t('price.config.agent.rate')}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative w-24">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={agentRules[level]}
                        onChange={(e) => handleAgentRuleChange(level, e.target.value)}
                        className="w-full pl-3 pr-8 py-2 border border-gray-300 rounded-lg text-right font-mono font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold">%</span>
                    </div>
                    <span className="text-sm font-medium opacity-60">{t('price.config.agent.ofBasePrice')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TIERED RULES TAB */}
          {activeTab === 'TIERED' && (
            <div className="animate-fade-in space-y-4">
              <p className="text-sm text-gray-500 mb-4" dangerouslySetInnerHTML={{ __html: t('price.config.tiered.description') }} />
              <p className="text-sm text-gray-500 mb-4">
                <em>{t('price.config.tiered.note')}</em>
              </p>

              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600 font-medium">
                    <tr>
                      <th className="px-4 py-3 text-left">{t('price.config.tiered.minQty')}</th>
                      <th className="px-4 py-3 text-left">{t('price.config.tiered.maxQty')}</th>
                      <th className="px-4 py-3 text-left">{t('price.config.tiered.priceRate')}</th>
                      <th className="w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {tieredRules.map((rule, idx) => (
                      <tr key={idx} className="group hover:bg-gray-50">
                        <td className="p-3">
                          <input
                            type="number"
                            value={rule.min}
                            onChange={(e) => handleTierChange(idx, 'min', e.target.value)}
                            className="w-20 px-2 py-1.5 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                          />
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <span className="text-gray-400 text-xs">{t('price.config.tiered.to')}</span>
                            <input
                              type="number"
                              value={rule.max ?? ''}
                              onChange={(e) => handleTierChange(idx, 'max', e.target.value)}
                              placeholder="∞"
                              className="w-20 px-2 py-1.5 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="relative w-24">
                            <input
                              type="number"
                              value={rule.discount}
                              onChange={(e) => handleTierChange(idx, 'discount', e.target.value)}
                              className="w-full pl-2 pr-6 py-1.5 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-right font-medium text-green-600"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs">%</span>
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          <button
                            onClick={() => removeTier(idx)}
                            className="text-gray-400 hover:text-red-500 transition-colors p-1 rounded hover:bg-red-50"
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {tieredRules.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-gray-400 italic">{t('price.config.tiered.noRules')}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <button
                onClick={addTier}
                className="flex items-center gap-2 px-4 py-2 text-sm text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors w-full justify-center border-dashed border-2"
              >
                <Plus size={16} /> {t('price.config.tiered.addTier')}
              </button>
            </div>
          )}

          {/* ONE TIME RULES TAB */}
          {activeTab === 'ONETIME' && (
            <div className="animate-fade-in space-y-6">
              <p className="text-sm text-gray-500 mb-4" dangerouslySetInnerHTML={{ __html: t('price.config.onetime.description') }} />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-5 border border-gray-200 rounded-xl bg-gray-50">
                  <h4 className="font-semibold text-gray-800 mb-2">{t('price.config.onetime.firstYear.title')}</h4>
                  <p className="text-xs text-gray-500 mb-4">
                    {t('price.config.onetime.firstYear.description')}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-600">x</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={oneTimeRules.firstYearMultiplier}
                      onChange={(e) => handleOneTimeRuleChange('firstYearMultiplier', e.target.value)}
                      className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold text-lg"
                    />
                  </div>
                </div>

                <div className="p-5 border border-gray-200 rounded-xl bg-gray-50">
                  <h4 className="font-semibold text-gray-800 mb-2">{t('price.config.onetime.secondYear.title')}</h4>
                  <p className="text-xs text-gray-500 mb-4">
                    {t('price.config.onetime.secondYear.description')}
                  </p>
                  <div className="relative w-32">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={oneTimeRules.secondYearMaintenance}
                      onChange={(e) => handleOneTimeRuleChange('secondYearMaintenance', e.target.value)}
                      className="w-full pl-3 pr-8 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-right font-bold text-lg"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium">%</span>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            onClick={handleSave}
            disabled={saving || loading}
            className="flex items-center gap-2 px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors font-medium shadow-sm disabled:opacity-70"
          >
            {saving ? t('price.config.saving') : <><Save size={18} /> {t('price.config.save')}</>}
          </button>
        </div>
      </div>
    </>
  );
};

export default PriceRulesModal;
