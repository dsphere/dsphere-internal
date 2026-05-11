/**
 * BPM Toolbar
 * 
 * Toolbar for the BPM Designer with common actions.
 */

import React from 'react';
import { ZoomIn, ZoomOut, Maximize2, Grid, Undo, Redo } from 'lucide-react';

interface BpmToolbarProps {
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFitToScreen?: () => void;
  onToggleGrid?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  showGrid?: boolean;
  tt: (key: string, fallback: string) => string;
}

const BpmToolbar: React.FC<BpmToolbarProps> = ({
  onZoomIn,
  onZoomOut,
  onFitToScreen,
  onToggleGrid,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  showGrid = true,
  tt
}) => {
  return (
    <div className="flex items-center gap-1 px-2 py-1 bg-white border-b border-gray-200">
      <button
        onClick={onUndo}
        disabled={!canUndo}
        className="p-1.5 hover:bg-gray-100 rounded disabled:opacity-30 disabled:cursor-not-allowed"
        title={tt('bpmDesigner.toolbar.undo', 'Undo')}
      >
        <Undo size={16} className="text-gray-600" />
      </button>
      <button
        onClick={onRedo}
        disabled={!canRedo}
        className="p-1.5 hover:bg-gray-100 rounded disabled:opacity-30 disabled:cursor-not-allowed"
        title={tt('bpmDesigner.toolbar.redo', 'Redo')}
      >
        <Redo size={16} className="text-gray-600" />
      </button>
      
      <div className="w-px h-5 bg-gray-200 mx-1" />
      
      <button
        onClick={onZoomIn}
        className="p-1.5 hover:bg-gray-100 rounded"
        title={tt('bpmDesigner.toolbar.zoomIn', 'Zoom In')}
      >
        <ZoomIn size={16} className="text-gray-600" />
      </button>
      <button
        onClick={onZoomOut}
        className="p-1.5 hover:bg-gray-100 rounded"
        title={tt('bpmDesigner.toolbar.zoomOut', 'Zoom Out')}
      >
        <ZoomOut size={16} className="text-gray-600" />
      </button>
      <button
        onClick={onFitToScreen}
        className="p-1.5 hover:bg-gray-100 rounded"
        title={tt('bpmDesigner.toolbar.fitToScreen', 'Fit to Screen')}
      >
        <Maximize2 size={16} className="text-gray-600" />
      </button>
      
      <div className="w-px h-5 bg-gray-200 mx-1" />
      
      <button
        onClick={onToggleGrid}
        className={`p-1.5 hover:bg-gray-100 rounded ${showGrid ? 'bg-gray-100' : ''}`}
        title={tt('bpmDesigner.toolbar.toggleGrid', 'Toggle Grid')}
      >
        <Grid size={16} className={showGrid ? 'text-indigo-600' : 'text-gray-600'} />
      </button>
    </div>
  );
};

export default BpmToolbar;
