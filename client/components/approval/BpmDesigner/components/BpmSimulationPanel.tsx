/**
 * BPM Simulation Panel
 * 
 * Displays simulation results and execution path preview.
 */

import React from 'react';
import { Play, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { BpmSimulationResult } from '../../../../services/api/bpm';

interface BpmSimulationPanelProps {
  simulation: BpmSimulationResult | null;
  onRun: () => void;
}

const BpmSimulationPanel: React.FC<BpmSimulationPanelProps> = ({ simulation, onRun }) => {
  const { t } = useLanguage();
  
  if (!simulation) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-gray-500">
        <Play size={32} className="mb-2 opacity-50" />
        <p className="text-sm">{t('bpmDesigner.simulation.noData') || 'No simulation run yet'}</p>
        <p className="text-xs mt-1 text-center">{t('bpmDesigner.simulation.noDataHint') || 'Click the Simulate button to preview execution path'}</p>
        <button
          onClick={onRun}
          className="mt-4 flex items-center gap-1.5 px-4 py-2 text-sm bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg"
        >
          <Play size={16} />
          {t('bpmDesigner.simulation.run') || 'Run Simulation'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className={`flex items-center gap-2 p-3 rounded-lg ${
        simulation.success ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'
      }`}>
        {simulation.success ? (
          <CheckCircle2 size={20} className="flex-shrink-0" />
        ) : (
          <XCircle size={20} className="flex-shrink-0" />
        )}
        <span className="text-sm font-medium">
          {simulation.success
            ? (t('bpmDesigner.simulation.success') || 'Simulation reached end node')
            : simulation.error || (t('bpmDesigner.simulation.failed') || 'Simulation did not reach end')
          }
        </span>
      </div>

      {/* Stats */}
      <div className="flex gap-4 text-sm">
        <div className="flex-1 p-2 bg-gray-50 rounded text-center">
          <div className="text-lg font-semibold text-gray-800">{simulation.nodeCount}</div>
          <div className="text-xs text-gray-500">{t('bpmDesigner.simulation.nodes') || 'Nodes'}</div>
        </div>
        <div className="flex-1 p-2 bg-gray-50 rounded text-center">
          <div className="text-lg font-semibold text-gray-800">{simulation.edgeCount}</div>
          <div className="text-xs text-gray-500">{t('bpmDesigner.simulation.edges') || 'Edges'}</div>
        </div>
        <div className="flex-1 p-2 bg-gray-50 rounded text-center">
          <div className="text-lg font-semibold text-gray-800">{simulation.path.length}</div>
          <div className="text-xs text-gray-500">{t('bpmDesigner.simulation.steps') || 'Steps'}</div>
        </div>
      </div>

      {/* Execution Path */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
          {t('bpmDesigner.simulation.path') || 'Execution Path'}
        </div>
        <div className="space-y-1 max-h-64 overflow-y-auto">
          {simulation.path.map((step, index) => (
            <div
              key={index}
              className="flex items-center gap-2 p-2 bg-gray-50 rounded text-sm"
            >
              <div className="w-6 h-6 flex items-center justify-center bg-indigo-100 text-indigo-700 rounded-full text-xs font-medium">
                {index + 1}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-gray-800 truncate">{step.label || step.nodeId}</div>
                {step.nodeType && (
                  <div className="text-xs text-gray-500">{step.nodeType}</div>
                )}
              </div>
              {step.action && (
                <div className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded">
                  {step.action}
                </div>
              )}
              {index < simulation.path.length - 1 && (
                <ArrowRight size={14} className="text-gray-400" />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Run again */}
      <button
        onClick={onRun}
        className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-sm border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg"
      >
        <Play size={16} />
        {t('bpmDesigner.simulation.runAgain') || 'Run Again'}
      </button>
    </div>
  );
};

export default BpmSimulationPanel;
