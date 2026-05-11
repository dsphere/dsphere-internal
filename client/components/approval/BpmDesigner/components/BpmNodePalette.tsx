/**
 * BPM Node Palette
 * 
 * Draggable palette of node types for adding to the BPM canvas.
 */

import React from 'react';
import { 
  Play, 
  StopCircle, 
  User, 
  Users, 
  GitFork, 
  GitMerge, 
  Timer, 
  AlertCircle, 
  RotateCcw, 
  UserPlus,
  ChevronRight
} from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { BpmNodeType } from '../../../../services/api/bpm';

interface NodeCategory {
  id: string;
  label: string;
  nodes: Array<{
    type: BpmNodeType;
    label: string;
    icon: React.ReactNode;
    description: string;
  }>;
}

const BpmNodePalette: React.FC = () => {
  const { t } = useLanguage();
  
  const categories: NodeCategory[] = [
    {
      id: 'control',
      label: t('bpmDesigner.palette.control') || 'Control Flow',
      nodes: [
        { type: 'start', label: t('bpmDesigner.node.start') || 'Start', icon: <Play size={16} />, description: 'Flow entry point' },
        { type: 'end', label: t('bpmDesigner.node.end') || 'End', icon: <StopCircle size={16} />, description: 'Flow termination' },
      ]
    },
    {
      id: 'tasks',
      label: t('bpmDesigner.palette.tasks') || 'Tasks',
      nodes: [
        { type: 'user_task', label: t('bpmDesigner.node.userTask') || 'User Task', icon: <User size={16} />, description: 'Assigned to specific user' },
        { type: 'role_task', label: t('bpmDesigner.node.roleTask') || 'Role Task', icon: <Users size={16} />, description: 'Assigned by role' },
        { type: 'supervisor_task', label: t('bpmDesigner.node.supervisorTask') || 'Supervisor Chain', icon: <ChevronRight size={16} />, description: 'Up the reporting chain' },
        { type: 'delegate_task', label: t('bpmDesigner.node.delegateTask') || 'Delegate', icon: <UserPlus size={16} />, description: 'Reassign to another' },
      ]
    },
    {
      id: 'gateways',
      label: t('bpmDesigner.palette.gateways') || 'Gateways',
      nodes: [
        { type: 'exclusive_gateway', label: t('bpmDesigner.node.exclusiveGateway') || 'Exclusive (XOR)', icon: <GitFork size={16} />, description: 'One path based on condition' },
        { type: 'parallel_gateway', label: t('bpmDesigner.node.parallelGateway') || 'Parallel (AND)', icon: <GitMerge size={16} />, description: 'All paths, wait for all' },
        { type: 'inclusive_gateway', label: t('bpmDesigner.node.inclusiveGateway') || 'Inclusive (OR)', icon: <GitFork size={16} />, description: 'One or more paths' },
      ]
    },
    {
      id: 'events',
      label: t('bpmDesigner.palette.events') || 'Events',
      nodes: [
        { type: 'timer_event', label: t('bpmDesigner.node.timerEvent') || 'Timer', icon: <Timer size={16} />, description: 'Scheduled delay' },
        { type: 'escalation_event', label: t('bpmDesigner.node.escalationEvent') || 'Escalation', icon: <AlertCircle size={16} />, description: 'SLA breach action' },
        { type: 'rework_loop', label: t('bpmDesigner.node.reworkLoop') || 'Rework Loop', icon: <RotateCcw size={16} />, description: 'Return to previous step' },
      ]
    }
  ];
  
  const handleDragStart = (e: React.DragEvent, nodeType: BpmNodeType, label: string) => {
    e.dataTransfer.setData('bpm/node-type', nodeType);
    e.dataTransfer.setData('bpm/node-label', label);
    e.dataTransfer.effectAllowed = 'copy';
  };
  
  return (
    <div className="p-3 space-y-4">
      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
        {t('bpmDesigner.palette.title') || 'Node Types'}
      </div>
      
      {categories.map((category) => (
        <div key={category.id} className="space-y-2">
          <div className="text-xs font-medium text-gray-600">{category.label}</div>
          <div className="space-y-1">
            {category.nodes.map((node) => (
              <div
                key={node.type}
                draggable
                onDragStart={(e) => handleDragStart(e, node.type, node.label)}
                className="flex items-center gap-2 px-2 py-2 rounded-lg bg-gray-50 hover:bg-indigo-50 border border-gray-200 hover:border-indigo-300 cursor-grab active:cursor-grabbing transition-colors group"
              >
                <div className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded bg-white border border-gray-200 group-hover:border-indigo-300 text-gray-600 group-hover:text-indigo-600">
                  {node.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-800 truncate">{node.label}</div>
                  <div className="text-xs text-gray-500 truncate">{node.description}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      
      <div className="pt-4 border-t border-gray-200">
        <div className="text-xs text-gray-500">
          {t('bpmDesigner.palette.hint') || 'Drag nodes to the canvas to add them to your flow.'}
        </div>
      </div>
    </div>
  );
};

export default BpmNodePalette;
