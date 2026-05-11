/**
 * BPM Designer Canvas
 * 
 * Visual graph editor canvas for BPM flow definitions.
 * Supports drag-and-drop, node selection, edge creation, and visual feedback.
 */

import React, { useCallback, useRef, useState, useMemo, useEffect } from 'react';
import { 
  Play, StopCircle, User, Users, GitFork, GitMerge, Timer, AlertCircle, 
  RotateCcw, UserPlus, ChevronRight, Plus, Trash2 
} from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { BpmGraphJson, BpmNode, BpmEdge, BpmValidationResult, BpmSimulationResult, BpmNodeType } from '../../../../services/api/bpm';

interface BpmDesignerCanvasProps {
  graphJson: BpmGraphJson;
  onGraphChange: (graph: BpmGraphJson) => void;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  validation: BpmValidationResult | null;
  simulation: BpmSimulationResult | null;
}

const NODE_WIDTH = 160;
const NODE_HEIGHT = 60;
const GRID_SIZE = 20;

const nodeIcons: Record<string, React.ReactNode> = {
  start: <Play size={18} />,
  end: <StopCircle size={18} />,
  user_task: <User size={18} />,
  role_task: <Users size={18} />,
  supervisor_task: <ChevronRight size={18} />,
  delegate_task: <UserPlus size={18} />,
  exclusive_gateway: <GitFork size={18} />,
  parallel_gateway: <GitMerge size={18} />,
  inclusive_gateway: <GitFork size={18} />,
  timer_event: <Timer size={18} />,
  escalation_event: <AlertCircle size={18} />,
  rework_loop: <RotateCcw size={18} />,
};

const nodeColors: Record<string, { bg: string; border: string; text: string }> = {
  start: { bg: 'bg-green-100', border: 'border-green-400', text: 'text-green-700' },
  end: { bg: 'bg-red-100', border: 'border-red-400', text: 'text-red-700' },
  user_task: { bg: 'bg-blue-100', border: 'border-blue-400', text: 'text-blue-700' },
  role_task: { bg: 'bg-indigo-100', border: 'border-indigo-400', text: 'text-indigo-700' },
  supervisor_task: { bg: 'bg-purple-100', border: 'border-purple-400', text: 'text-purple-700' },
  delegate_task: { bg: 'bg-pink-100', border: 'border-pink-400', text: 'text-pink-700' },
  exclusive_gateway: { bg: 'bg-amber-100', border: 'border-amber-400', text: 'text-amber-700' },
  parallel_gateway: { bg: 'bg-orange-100', border: 'border-orange-400', text: 'text-orange-700' },
  inclusive_gateway: { bg: 'bg-yellow-100', border: 'border-yellow-400', text: 'text-yellow-700' },
  timer_event: { bg: 'bg-cyan-100', border: 'border-cyan-400', text: 'text-cyan-700' },
  escalation_event: { bg: 'bg-rose-100', border: 'border-rose-400', text: 'text-rose-700' },
  rework_loop: { bg: 'bg-slate-100', border: 'border-slate-400', text: 'text-slate-700' },
};

const BpmDesignerCanvas: React.FC<BpmDesignerCanvasProps> = ({
  graphJson,
  onGraphChange,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  validation,
  simulation
}) => {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [draggingNode, setDraggingNode] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const connectingFromRef = useRef<string | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  
  // Keep ref in sync with state
  useEffect(() => {
    connectingFromRef.current = connectingFrom;
  }, [connectingFrom]);
  
  // Snap to grid
  const snapToGrid = (value: number) => Math.round(value / GRID_SIZE) * GRID_SIZE;
  
  // Handle drop from palette
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const nodeType = e.dataTransfer.getData('bpm/node-type') as BpmNodeType;
    const nodeLabel = e.dataTransfer.getData('bpm/node-label');
    
    if (!nodeType || !canvasRef.current) return;
    
    const rect = canvasRef.current.getBoundingClientRect();
    const x = snapToGrid(e.clientX - rect.left - NODE_WIDTH / 2);
    const y = snapToGrid(e.clientY - rect.top - NODE_HEIGHT / 2);
    
    const defaultConfig =
      nodeType === 'supervisor_task'
        ? { maxDepth: 1 }
        : {};

    const newNode: BpmNode = {
      id: `${nodeType}-${Date.now()}`,
      type: nodeType,
      label: nodeLabel || nodeType,
      position: { x, y },
      config: defaultConfig
    };
    
    onGraphChange({
      ...graphJson,
      nodes: [...graphJson.nodes, newNode]
    });
    
    onSelectNode(newNode.id);
  }, [graphJson, onGraphChange, onSelectNode]);
  
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  
  // Get client coordinates from mouse or touch event
  const getClientCoords = (e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent): { clientX: number; clientY: number } | null => {
    if ('touches' in e) {
      if (e.touches.length > 0) {
        return { clientX: e.touches[0].clientX, clientY: e.touches[0].clientY };
      }
      if ('changedTouches' in e && e.changedTouches.length > 0) {
        return { clientX: e.changedTouches[0].clientX, clientY: e.changedTouches[0].clientY };
      }
      return null;
    }
    return { clientX: e.clientX, clientY: e.clientY };
  };

  // Node dragging - mouse
  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    
    // If we're in connecting mode, don't start dragging - let the connector handle it
    if (connectingFromRef.current !== null) {
      return;
    }
    
    const node = graphJson.nodes.find(n => n.id === nodeId);
    if (!node || !node.position) return;
    
    setDraggingNode(nodeId);
    setDragOffset({
      x: e.clientX - (node.position.x || 0),
      y: e.clientY - (node.position.y || 0)
    });
    onSelectNode(nodeId);
    onSelectEdge(null);
  };

  // Node dragging - touch
  const handleNodeTouchStart = (e: React.TouchEvent, nodeId: string) => {
    e.stopPropagation();
    
    // If we're in connecting mode, don't start dragging
    if (connectingFromRef.current !== null) {
      return;
    }
    
    const coords = getClientCoords(e);
    if (!coords) return;
    
    const node = graphJson.nodes.find(n => n.id === nodeId);
    if (!node || !node.position) return;
    
    setDraggingNode(nodeId);
    setDragOffset({
      x: coords.clientX - (node.position.x || 0),
      y: coords.clientY - (node.position.y || 0)
    });
    onSelectNode(nodeId);
    onSelectEdge(null);
  };
  
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    
    if (draggingNode) {
      const newX = snapToGrid(e.clientX - dragOffset.x);
      const newY = snapToGrid(e.clientY - dragOffset.y);
      
      onGraphChange({
        ...graphJson,
        nodes: graphJson.nodes.map(n =>
          n.id === draggingNode ? { ...n, position: { x: newX, y: newY } } : n
        )
      });
    }
  }, [draggingNode, dragOffset, graphJson, onGraphChange]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!canvasRef.current) return;
    const coords = getClientCoords(e);
    if (!coords) return;
    
    const rect = canvasRef.current.getBoundingClientRect();
    setMousePos({ x: coords.clientX - rect.left, y: coords.clientY - rect.top });
    
    if (draggingNode) {
      e.preventDefault(); // Prevent scrolling while dragging
      const newX = snapToGrid(coords.clientX - dragOffset.x);
      const newY = snapToGrid(coords.clientY - dragOffset.y);
      
      onGraphChange({
        ...graphJson,
        nodes: graphJson.nodes.map(n =>
          n.id === draggingNode ? { ...n, position: { x: newX, y: newY } } : n
        )
      });
    }
  }, [draggingNode, dragOffset, graphJson, onGraphChange]);
  
  const handleMouseUp = useCallback(() => {
    setDraggingNode(null);
  }, []);

  const handleTouchEnd = useCallback(() => {
    setDraggingNode(null);
  }, []);
  
  // Click on canvas to deselect and cancel connecting
  const handleCanvasClick = (e: React.MouseEvent) => {
    if (e.target === canvasRef.current) {
      onSelectNode(null);
      onSelectEdge(null);
      connectingFromRef.current = null;
      setConnectingFrom(null);
    }
  };
  
  // Handle connector interaction - unified for mouse and touch
  const handleConnectorInteraction = (nodeId: string, clientX: number, clientY: number) => {
    // Initialize mouse position
    if (canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      setMousePos({ x: clientX - rect.left, y: clientY - rect.top });
    }
    
    const currentConnecting = connectingFromRef.current;
    
    if (currentConnecting === null) {
      // Start connecting from this node
      connectingFromRef.current = nodeId;
      setConnectingFrom(nodeId);
    } else if (currentConnecting !== nodeId) {
      // Complete connection - create edge
      const sourceId = currentConnecting;
      const targetId = nodeId;
      const edgeId = `edge-${sourceId}-${targetId}-${Date.now()}`;
      
      const newEdge: BpmEdge = {
        id: edgeId,
        sourceNodeId: sourceId,
        targetNodeId: targetId,
        type: 'sequence'
      };
      
      // Ensure edges array exists
      const currentEdges = graphJson.edges || [];
      const currentNodes = graphJson.nodes || [];
      
      // Update graph with new edge
      const updatedGraph: BpmGraphJson = {
        nodes: currentNodes,
        edges: [...currentEdges, newEdge]
      };
      
      // Reset connecting state FIRST to prevent any race conditions
      connectingFromRef.current = null;
      setConnectingFrom(null);
      
      // Then update the graph
      onGraphChange(updatedGraph);
      onSelectEdge(edgeId);
    }
  };

  // Mouse handler for connectors
  const handleConnectorMouseDown = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    e.preventDefault();
    handleConnectorInteraction(nodeId, e.clientX, e.clientY);
  };

  // Touch handler for connectors
  const handleConnectorTouchStart = (e: React.TouchEvent, nodeId: string) => {
    e.stopPropagation();
    e.preventDefault();
    const coords = getClientCoords(e);
    if (coords) {
      handleConnectorInteraction(nodeId, coords.clientX, coords.clientY);
    }
  };
  
  // Delete selected
  const handleDelete = useCallback(() => {
    if (selectedNodeId) {
      onGraphChange({
        nodes: graphJson.nodes.filter(n => n.id !== selectedNodeId),
        edges: graphJson.edges.filter(e => e.sourceNodeId !== selectedNodeId && e.targetNodeId !== selectedNodeId)
      });
      onSelectNode(null);
    } else if (selectedEdgeId) {
      onGraphChange({
        ...graphJson,
        edges: graphJson.edges.filter(e => e.id !== selectedEdgeId)
      });
      onSelectEdge(null);
    }
  }, [selectedNodeId, selectedEdgeId, graphJson, onGraphChange, onSelectNode, onSelectEdge]);
  
  // Keyboard handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        connectingFromRef.current = null;
        setConnectingFrom(null);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
        handleDelete();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDelete]);
  
  // Simulation path highlighting
  const simulationPath = useMemo(() => {
    if (!simulation?.path) return new Set<string>();
    return new Set(simulation.path.map(p => p.nodeId));
  }, [simulation]);
  
  // Calculate edge path
  const getEdgePath = (edge: BpmEdge): string => {
    const source = graphJson.nodes.find(n => n.id === edge.sourceNodeId);
    const target = graphJson.nodes.find(n => n.id === edge.targetNodeId);
    if (!source?.position || !target?.position) return '';
    
    const sx = source.position.x + NODE_WIDTH;
    const sy = source.position.y + NODE_HEIGHT / 2;
    const tx = target.position.x;
    const ty = target.position.y + NODE_HEIGHT / 2;
    
    const dx = tx - sx;
    const controlOffset = Math.min(Math.abs(dx) / 2, 100);
    
    return `M ${sx} ${sy} C ${sx + controlOffset} ${sy}, ${tx - controlOffset} ${ty}, ${tx} ${ty}`;
  };
  
  return (
    <div
      ref={canvasRef}
      className="relative w-full h-full bg-gray-100 overflow-auto touch-none"
      style={{ 
        backgroundImage: 'radial-gradient(circle, #d1d5db 1px, transparent 1px)',
        backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`
      }}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onClick={handleCanvasClick}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {/* Connection line being drawn */}
      {connectingFrom && (
        <>
          {/* Visual indicator for connecting mode */}
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-indigo-600 text-white text-sm rounded-full shadow-lg">
            {t('bpmDesigner.canvas.connecting') || 'Click target node to connect, ESC to cancel'}
          </div>
          <svg 
            className="absolute top-0 left-0 pointer-events-none overflow-visible" 
            style={{ zIndex: 100, width: '100%', height: '100%' }}
          >
            <line
              x1={(graphJson.nodes.find(n => n.id === connectingFrom)?.position?.x || 0) + NODE_WIDTH}
              y1={(graphJson.nodes.find(n => n.id === connectingFrom)?.position?.y || 0) + NODE_HEIGHT / 2}
              x2={mousePos.x}
              y2={mousePos.y}
              stroke="#6366f1"
              strokeWidth={3}
              strokeDasharray="8,4"
            />
            {/* Circle at cursor position */}
            <circle
              cx={mousePos.x}
              cy={mousePos.y}
              r={6}
              fill="#6366f1"
              opacity={0.6}
            />
          </svg>
        </>
      )}
      
      {/* Edges */}
      <svg 
        className="absolute top-0 left-0 pointer-events-none overflow-visible" 
        style={{ zIndex: 5, width: '100%', height: '100%', minWidth: 2000, minHeight: 2000 }}
      >
        <defs>
          <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#6b7280" />
          </marker>
          <marker id="arrowhead-selected" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#4f46e5" />
          </marker>
        </defs>
        {graphJson.edges.map(edge => {
          const pathD = getEdgePath(edge);
          if (!pathD) return null;
          return (
            <g key={edge.id}>
              <path
                d={pathD}
                fill="none"
                stroke={selectedEdgeId === edge.id ? '#4f46e5' : '#6b7280'}
                strokeWidth={selectedEdgeId === edge.id ? 3 : 2}
                markerEnd={selectedEdgeId === edge.id ? 'url(#arrowhead-selected)' : 'url(#arrowhead)'}
                className="cursor-pointer pointer-events-auto"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                  onSelectNode(null);
                }}
              />
              {edge.label && (
                <text
                  x={(graphJson.nodes.find(n => n.id === edge.sourceNodeId)?.position?.x || 0) + NODE_WIDTH + 
                     ((graphJson.nodes.find(n => n.id === edge.targetNodeId)?.position?.x || 0) - 
                      (graphJson.nodes.find(n => n.id === edge.sourceNodeId)?.position?.x || 0) - NODE_WIDTH) / 2}
                  y={(graphJson.nodes.find(n => n.id === edge.sourceNodeId)?.position?.y || 0) + NODE_HEIGHT / 2 - 10}
                  textAnchor="middle"
                  className="text-xs fill-gray-500"
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      
      {/* Nodes */}
      {graphJson.nodes.map(node => {
        const colors = nodeColors[node.type] || { bg: 'bg-gray-100', border: 'border-gray-400', text: 'text-gray-700' };
        const isSelected = selectedNodeId === node.id;
        const isInSimPath = simulationPath.has(node.id);
        
        return (
          <div
            key={node.id}
            className={`absolute flex items-center gap-2 px-3 py-2 rounded-lg border-2 cursor-move transition-shadow select-none ${colors.bg} ${
              isSelected ? 'border-indigo-500 shadow-lg ring-2 ring-indigo-200' : colors.border
            } ${isInSimPath ? 'ring-2 ring-green-400' : ''}`}
            style={{
              left: node.position?.x || 0,
              top: node.position?.y || 0,
              width: NODE_WIDTH,
              height: NODE_HEIGHT,
              zIndex: isSelected ? 20 : 10
            }}
            onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
            onTouchStart={(e) => handleNodeTouchStart(e, node.id)}
          >
            <div className={`flex-shrink-0 ${colors.text}`}>
              {nodeIcons[node.type] || <div className="w-4 h-4" />}
            </div>
            <div className="flex-1 min-w-0 truncate text-sm font-medium text-gray-800">
              {node.label || node.type}
            </div>
            
            {/* Connection points - input (left side) */}
            {node.type !== 'start' && (
              <div
                className={`absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 bg-white cursor-crosshair transition-colors flex items-center justify-center ${
                  connectingFrom ? 'border-indigo-400 hover:bg-indigo-100' : 'border-gray-300 hover:border-indigo-400'
                }`}
                onMouseDown={(e) => handleConnectorMouseDown(e, node.id)}
                onTouchStart={(e) => handleConnectorTouchStart(e, node.id)}
              />
            )}
            {/* Connection points - output (right side) */}
            {node.type !== 'end' && (
              <div
                className={`absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 bg-white cursor-crosshair transition-colors flex items-center justify-center ${
                  connectingFrom === node.id ? 'border-indigo-500 bg-indigo-100' : 'border-gray-300 hover:border-indigo-400'
                }`}
                onMouseDown={(e) => handleConnectorMouseDown(e, node.id)}
                onTouchStart={(e) => handleConnectorTouchStart(e, node.id)}
              >
                {connectingFrom === null && (
                  <Plus size={12} className="text-gray-400" />
                )}
              </div>
            )}
          </div>
        );
      })}
      
      {/* Delete button for selected */}
      {(selectedNodeId || selectedEdgeId) && (
        <div className="absolute top-4 right-4 z-30">
          <button
            onClick={handleDelete}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-red-600 text-white hover:bg-red-700 rounded-lg shadow"
          >
            <Trash2 size={14} />
            {t('common.delete') || 'Delete'}
          </button>
        </div>
      )}
      
      {/* Empty state */}
      {graphJson.nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center text-gray-500">
            <GitFork size={48} className="mx-auto mb-3 opacity-30" />
            <p className="text-lg font-medium">{t('bpmDesigner.canvas.empty') || 'Start building your flow'}</p>
            <p className="text-sm">{t('bpmDesigner.canvas.emptyHint') || 'Drag nodes from the palette on the left'}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default BpmDesignerCanvas;
