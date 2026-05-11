import React from 'react';
import { ChevronDown, ChevronRight, Minus, Plus, RefreshCcw, User, Users } from 'lucide-react';
import UiButton from '../uicontrols/UiButton';
import type { SalesMember } from '../../types';

type StepTemplate = {
  kind?: string;
  maxDepth?: number;
  roleKey?: string;
  userId?: number;
  user_id?: number;
};

export type ApprovalCanvasNode = {
  id: string;
  kind: string;
  kindLabel: string;
  title: string;
  subtitle: string;
};

const NODE_WIDTH = 260;
const NODE_HEIGHT = 132;
const NODE_GAP_Y = 36;
const NODE_GAP_X = 44;
const CANVAS_PAD_X = 48;
const CANVAS_PAD_Y = 40;
const ZOOM_MIN = 0.45;
const ZOOM_MAX = 2;

type Point = { x: number; y: number };

const clampZoom = (value: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value));

function memberNameForId(members: SalesMember[], userId: number): string {
  const m = members.find((x) => String(x.id) === String(userId));
  return m?.name?.trim() ? m.name.trim() : `#${userId}`;
}

/** Map persisted step JSON → display rows (same semantics as former xyflow node `data`). */
export function mapApprovalStepsToCanvasNodes(
  steps: StepTemplate[],
  tt: (key: string, fallback: string) => string,
  members: SalesMember[]
): ApprovalCanvasNode[] {
  const list = Array.isArray(steps) ? steps : [];
  return list.map((step, i) => {
    const kind = String(step?.kind || '').trim();
    let kindLabel = '';
    let title = '';
    let subtitle = '';

    if (kind === 'supervisor_chain') {
      kindLabel = tt('hr.leave.flow.kind.supervisorChain', 'Supervisor chain');
      title = tt('hr.leave.flow.kind.supervisorChain', 'Supervisor chain');
      const max = Math.min(Number(step.maxDepth) || 10, 20);
      subtitle = tt('hr.leave.flow.supervisorHint', 'Up to {max} levels along the applicant manager chain').replace(
        '{max}',
        String(max)
      );
    } else if (kind === 'role') {
      kindLabel = tt('hr.leave.flow.kind.role', 'Role');
      title = String(step.roleKey || '').trim() || '—';
      subtitle = tt('hr.leave.flow.roleHint', 'Approver resolved by role membership');
    } else if (kind === 'fixed_user') {
      const uid = Number(step.userId ?? step.user_id);
      kindLabel = tt('hr.leave.flow.kind.fixedUser', 'Fixed user');
      title = uid && Number.isFinite(uid) ? memberNameForId(members, Math.floor(uid)) : '—';
      subtitle = tt('hr.leave.flow.fixedUserHint', 'Specific user approves this step');
    } else {
      kindLabel = kind || '—';
      title = kind || '—';
      subtitle = '';
    }

    return {
      id: `approval-step-${i}`,
      kind,
      kindLabel,
      title,
      subtitle
    };
  });
}

const kindHeaderTheme = (kind: string) => {
  if (kind === 'supervisor_chain') {
    return {
      headerClass: 'bg-blue-50 border-blue-200 text-blue-700',
      Icon: Users
    };
  }
  if (kind === 'role') {
    return {
      headerClass: 'bg-amber-50 border-amber-200 text-amber-700',
      Icon: ChevronRight
    };
  }
  if (kind === 'fixed_user') {
    return {
      headerClass: 'bg-emerald-50 border-emerald-200 text-emerald-700',
      Icon: User
    };
  }
  return {
    headerClass: 'bg-gray-50 border-gray-200 text-gray-700',
    Icon: ChevronDown
  };
};

export interface ApprovalStepsWorkflowCanvasProps {
  nodes: ApprovalCanvasNode[];
  tt: (key: string, fallback: string) => string;
  /** Tailwind height classes for the framed canvas (e.g. tall preview vs compact edit rail). */
  frameClassName?: string;
  /** Smaller toolbar / tip text for the edit sidebar. */
  compact?: boolean;
  orientation?: 'vertical' | 'horizontal';
}

/**
 * QA TestCase workflow tab–style canvas (pan / ctrl+wheel zoom / dot grid / SVG edges),
 * laid out as a vertical approval chain (no @xyflow).
 */
const ApprovalStepsWorkflowCanvas: React.FC<ApprovalStepsWorkflowCanvasProps> = ({
  nodes,
  tt,
  frameClassName = 'h-[70vh] max-h-[520px] min-h-[360px]',
  compact = false,
  orientation = 'vertical'
}) => {
  const arrowMarkerId = React.useId().replace(/:/g, '');
  const [zoom, setZoom] = React.useState(1);
  const [viewport, setViewport] = React.useState<Point>({ x: CANVAS_PAD_X, y: CANVAS_PAD_Y });

  const layout = React.useMemo(() => {
    const isHorizontal = orientation === 'horizontal';
    const positions: Point[] = nodes.map((_, i) =>
      isHorizontal
        ? {
            x: CANVAS_PAD_X + i * (NODE_WIDTH + NODE_GAP_X),
            y: CANVAS_PAD_Y
          }
        : {
            x: CANVAS_PAD_X,
            y: CANVAS_PAD_Y + i * (NODE_HEIGHT + NODE_GAP_Y)
          }
    );
    const innerWidth =
      nodes.length === 0
        ? 160
        : isHorizontal
          ? CANVAS_PAD_X * 2 + nodes.length * NODE_WIDTH + Math.max(0, nodes.length - 1) * NODE_GAP_X
          : CANVAS_PAD_X * 2 + NODE_WIDTH;
    const innerHeight =
      nodes.length === 0
        ? 120
        : isHorizontal
          ? CANVAS_PAD_Y * 2 + NODE_HEIGHT
          : CANVAS_PAD_Y * 2 + nodes.length * NODE_HEIGHT + Math.max(0, nodes.length - 1) * NODE_GAP_Y;
    return { positions, innerWidth, innerHeight };
  }, [nodes, orientation]);

  const zoomIn = () => setZoom((prev) => clampZoom(prev + 0.1));
  const zoomOut = () => setZoom((prev) => clampZoom(prev - 0.1));
  const resetViewport = () => {
    setZoom(1);
    setViewport({ x: CANVAS_PAD_X, y: CANVAS_PAD_Y });
  };

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/90 text-xs text-gray-500 px-3 py-10">
        {tt('hr.leave.flow.empty', 'No steps defined.')}
      </div>
    );
  }

  const { positions, innerWidth, innerHeight } = layout;

  return (
    <div className={`rounded-xl border border-gray-200 bg-white ${compact ? 'p-3 space-y-2' : 'p-4 md:p-5 space-y-4'}`}>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <div className="text-gray-500">
          {tt('hr.leave.flow.stepsOnCanvas', '{count} step(s)').replace('{count}', String(nodes.length))}
        </div>
        <div className="flex items-center gap-1.5">
          <UiButton
            type="button"
            onClick={zoomOut}
            className="px-2 py-1 rounded-md border border-gray-200 text-gray-700 bg-white hover:bg-gray-50"
          >
            <Minus size={14} />
          </UiButton>
          <div className="px-2 py-1 rounded-md border border-gray-200 text-xs text-gray-700 min-w-[64px] text-center">
            {Math.round(zoom * 100)}%
          </div>
          <UiButton
            type="button"
            onClick={zoomIn}
            className="px-2 py-1 rounded-md border border-gray-200 text-gray-700 bg-white hover:bg-gray-50"
          >
            <Plus size={14} />
          </UiButton>
          <UiButton
            type="button"
            onClick={resetViewport}
            className="px-2.5 py-1 rounded-md border border-gray-200 text-xs text-gray-700 bg-white hover:bg-gray-50 inline-flex items-center gap-1"
          >
            <RefreshCcw size={12} />
            {tt('qa.workflow.reset', 'Reset')}
          </UiButton>
        </div>
      </div>

      <div
        className={`relative w-full rounded-xl border border-gray-200 bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:16px_16px] overflow-hidden select-none ${frameClassName}`}
        onWheel={(event) => {
          if (!event.ctrlKey && !event.metaKey) return;
          event.preventDefault();
          const nextZoom = clampZoom(zoom * Math.exp(-event.deltaY * 0.002));
          if (nextZoom === zoom) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const pointerX = event.clientX - rect.left;
          const pointerY = event.clientY - rect.top;
          const worldX = (pointerX - viewport.x) / zoom;
          const worldY = (pointerY - viewport.y) / zoom;
          setZoom(nextZoom);
          setViewport({
            x: pointerX - worldX * nextZoom,
            y: pointerY - worldY * nextZoom
          });
        }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            width: innerWidth,
            height: innerHeight,
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${zoom})`
          }}
        >
          <svg
            width={innerWidth}
            height={innerHeight}
            className="absolute left-0 top-0 pointer-events-none"
          >
            <defs>
              <marker
                id={arrowMarkerId}
                markerWidth="7"
                markerHeight="7"
                refX="6"
                refY="3.5"
                orient="auto"
              >
                <polygon points="0 0, 7 3.5, 0 7" fill="#9ca3af" />
              </marker>
            </defs>
            {nodes.map((_, index) => {
              if (index === nodes.length - 1) return null;
              const start = positions[index];
              const end = positions[index + 1];
              if (!start || !end) return null;
              const isHorizontal = orientation === 'horizontal';
              const startX = isHorizontal ? start.x + NODE_WIDTH : start.x + NODE_WIDTH / 2;
              const startY = isHorizontal ? start.y + NODE_HEIGHT / 2 : start.y + NODE_HEIGHT;
              const endX = isHorizontal ? end.x : end.x + NODE_WIDTH / 2;
              const endY = isHorizontal ? end.y + NODE_HEIGHT / 2 : end.y;
              const midX = (startX + endX) / 2;
              const midY = (startY + endY) / 2;
              return (
                <path
                  key={`edge-${orientation}-${nodes[index].id}-${nodes[index + 1].id}`}
                  d={
                    isHorizontal
                      ? `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`
                      : `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`
                  }
                  stroke="#9ca3af"
                  strokeWidth="1.5"
                  fill="none"
                  markerEnd={`url(#${arrowMarkerId})`}
                />
              );
            })}
          </svg>

          {nodes.map((node, index) => {
            const pos = positions[index] || { x: CANVAS_PAD_X, y: CANVAS_PAD_Y };
            const theme = kindHeaderTheme(node.kind);
            const HeaderIcon = theme.Icon;
            return (
              <div
                key={node.id}
                className="absolute rounded-xl border border-gray-300 bg-white shadow-sm px-3 py-2.5"
                style={{
                  width: NODE_WIDTH,
                  minHeight: NODE_HEIGHT,
                  transform: `translate(${pos.x}px, ${pos.y}px)`
                }}
              >
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 h-3 w-3 rounded-full border border-gray-300 bg-white" />
                <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 h-3 w-3 rounded-full border border-gray-300 bg-white" />
                <div
                  className={`-mx-2 -mt-1.5 mb-1 px-2 py-1 rounded-t-md border-b text-[10px] font-semibold uppercase tracking-wide flex items-center gap-1 ${theme.headerClass}`}
                >
                  <HeaderIcon size={11} />
                  <span>{node.kindLabel}</span>
                  <span className="ml-auto">
                    {tt('hr.leave.flow.stepLabel', 'Step {n}').replace('{n}', String(index + 1))}
                  </span>
                </div>
                <div className="text-sm font-semibold text-gray-800 leading-tight break-words">{node.title}</div>
                {node.subtitle ? (
                  <div className="text-[11px] text-gray-500 mt-1 leading-snug line-clamp-3">{node.subtitle}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className={`text-gray-500 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
        {tt(
          'hr.leave.flow.workflowCanvasTip',
          'Tip: Hold Ctrl / ⌘ and scroll to zoom, or use +/- and Reset controls (QA-style canvas).'
        )}
      </div>
    </div>
  );
};

export default ApprovalStepsWorkflowCanvas;
