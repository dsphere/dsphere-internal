import React from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { type ResourceCatalogTreeNode } from '../../../utils/resourceVersionMenuStrategyParse';

const TREE_ROW_PL = [
  'pl-2',
  'pl-4',
  'pl-6',
  'pl-8',
  'pl-10',
  'pl-12',
  'pl-14',
  'pl-16',
  'pl-[4.25rem]',
  'pl-[5rem]',
  'pl-[5.75rem]',
] as const;

function treeRowPlClass(depth: number): string {
  return TREE_ROW_PL[Math.min(Math.max(depth, 0), TREE_ROW_PL.length - 1)] ?? 'pl-16';
}

export interface ProductStructureCatalogTreeBranchProps {
  nodes: ResourceCatalogTreeNode[];
  depth: number;
  expandedKeys: Set<string>;
  onToggleNode: (nodeId: string) => void;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}

export function ProductStructureCatalogTreeBranch({
  nodes,
  depth,
  expandedKeys,
  onToggleNode,
  selectedNodeId,
  onSelectNode,
}: ProductStructureCatalogTreeBranchProps): React.ReactElement {
  return (
    <>
      {nodes.map((node) => {
        const hasKids = node.children.length > 0;
        const isOpen = expandedKeys.has(node.id);
        const isSel = selectedNodeId === node.id;
        return (
          <React.Fragment key={node.id}>
            <div
              role="treeitem"
              aria-expanded={hasKids ? isOpen : undefined}
              tabIndex={0}
              className={`mb-1 flex items-center justify-between rounded-lg text-sm cursor-pointer transition-colors ${treeRowPlClass(depth)} ${
                isSel ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-100'
              }`}
              onClick={() => onSelectNode(node.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectNode(node.id);
                }
              }}
            >
              <div className="flex items-center gap-2 p-2 min-w-0 flex-1">
                {hasKids ? (
                  <button
                    type="button"
                    className="w-4 h-4 flex items-center justify-center shrink-0 rounded text-gray-500 hover:bg-gray-200"
                    aria-expanded={isOpen}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleNode(node.id);
                    }}
                  >
                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  </button>
                ) : (
                  <span className="w-4 h-4 shrink-0" aria-hidden />
                )}
                {hasKids ? (
                  isOpen ? (
                    <FolderOpen size={16} className={isSel ? 'text-blue-500 shrink-0' : 'text-gray-400 shrink-0'} />
                  ) : (
                    <Folder size={16} className={isSel ? 'text-blue-500 shrink-0' : 'text-gray-400 shrink-0'} />
                  )
                ) : (
                  <Folder size={16} className={isSel ? 'text-blue-500 shrink-0' : 'text-gray-400 shrink-0'} />
                )}
                <span className="truncate min-w-0" title={node.label}>
                  {node.label}
                </span>
              </div>
              {node.remark ? (
                <span className={`mr-2 shrink-0 max-w-[38%] truncate rounded px-2 py-0.5 text-[10px] border ${isSel ? 'bg-blue-100 text-blue-700 border-blue-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`} title={node.remark}>
                  {node.remark}
                </span>
              ) : null}
            </div>
            {hasKids && isOpen ? (
              <ProductStructureCatalogTreeBranch
                nodes={node.children}
                depth={depth + 1}
                expandedKeys={expandedKeys}
                onToggleNode={onToggleNode}
                selectedNodeId={selectedNodeId}
                onSelectNode={onSelectNode}
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
}

export function collectAllNodeIds(nodes: ResourceCatalogTreeNode[]): string[] {
  const out: string[] = [];
  const walk = (list: ResourceCatalogTreeNode[]) => {
    list.forEach((n) => {
      out.push(n.id);
      if (n.children.length > 0) walk(n.children);
    });
  };
  walk(nodes);
  return out;
}

export function firstNodeId(nodes: ResourceCatalogTreeNode[]): string | null {
  if (!nodes.length) return null;
  return nodes[0]?.id ?? null;
}
