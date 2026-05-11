import React, { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, FolderOpen, Folder, Layers } from 'lucide-react';
import type { ModuleTreeNode } from './hooks/useQAModuleTree';

function buildSidebarDups(siblings: ModuleTreeNode[]): Set<string> {
    const counts = new Map<string, number>();
    for (const s of siblings) {
        counts.set(s.name, (counts.get(s.name) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [name, count] of counts) {
        if (count > 1) dups.add(name);
    }
    return dups;
}

interface QAModuleTreeSidebarProps {
    tree: ModuleTreeNode[];
    loading: boolean;
    selectedNodeId: string | null;
    onSelect: (id: string | null) => void;
    expandedKeys: Set<string>;
    onToggleExpand: (key: string) => void;
    t: (key: string) => string;
}

const TreeNodeItem: React.FC<{
    node: ModuleTreeNode;
    depth: number;
    dupNames: Set<string>;
    selectedNodeId: string | null;
    onSelect: (id: string | null) => void;
    expandedKeys: Set<string>;
    onToggleExpand: (key: string) => void;
}> = ({ node, depth, dupNames, selectedNodeId, onSelect, expandedKeys, onToggleExpand }) => {
    const isExpanded = expandedKeys.has(node.id);
    const isSelected = selectedNodeId === node.id;
    const hasChildren = node.children.length > 0;
    const baseName = (!node.isProductLine && dupNames.has(node.name) && node.sourceUid)
        ? `${node.name} (${node.sourceUid})`
        : node.name;
    const displayName = (!node.isProductLine && node.moduleNo) ? `${baseName}` : baseName;

    return (
        <div>
            <div
                className={`flex items-center gap-1 cursor-pointer rounded transition-colors group ${isSelected ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-100 text-gray-700'}`}
                style={{ paddingLeft: `${depth * 16 + 4}px` }}
            >
                {hasChildren ? (
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onToggleExpand(node.id); }}
                        className="p-0.5 text-gray-400 hover:text-gray-600 shrink-0"
                    >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                ) : (
                    <span className="w-[18px] shrink-0" />
                )}
                <button
                    type="button"
                    onClick={() => onSelect(node.id)}
                    className="flex items-center gap-1.5 flex-1 py-1.5 pr-2 text-left text-sm truncate min-w-0"
                    title={displayName}
                >
                    {node.isProductLine ? (
                        <Layers size={14} className={`shrink-0 ${isSelected ? 'text-blue-600' : 'text-gray-400'}`} />
                    ) : hasChildren && isExpanded ? (
                        <FolderOpen size={14} className={`shrink-0 ${isSelected ? 'text-blue-600' : 'text-amber-500'}`} />
                    ) : (
                        <Folder size={14} className={`shrink-0 ${isSelected ? 'text-blue-600' : 'text-gray-400'}`} />
                    )}
                    {!node.isProductLine && node.moduleNo != null && (
                        <span className="text-gray-400 text-[10px] font-mono shrink-0">{node.moduleNo}</span>
                    )}
                    <span className="truncate">{displayName}</span>
                </button>
            </div>
            {isExpanded && hasChildren && (() => {
                const childDups = buildSidebarDups(node.children);
                return (
                    <div>
                        {node.children.map(child => (
                            <TreeNodeItem
                                key={child.id}
                                node={child}
                                depth={depth + 1}
                                dupNames={childDups}
                                selectedNodeId={selectedNodeId}
                                onSelect={onSelect}
                                expandedKeys={expandedKeys}
                                onToggleExpand={onToggleExpand}
                            />
                        ))}
                    </div>
                );
            })()}
        </div>
    );
};

const QAModuleTreeSidebar: React.FC<QAModuleTreeSidebarProps> = ({
    tree, loading, selectedNodeId, onSelect, expandedKeys, onToggleExpand, t,
}) => {
    const [collapsed, setCollapsed] = useState(false);

    if (collapsed) {
        return (
            <div className="w-10 border-r border-gray-200 bg-gray-50 flex flex-col items-center pt-2 shrink-0">
                <button
                    type="button"
                    onClick={() => setCollapsed(false)}
                    className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 rounded transition-colors"
                    title={t('qa.sidebar.expand')}
                >
                    <ChevronRight size={16} />
                </button>
            </div>
        );
    }

    return (
        <div className="w-56 border-r border-gray-200 bg-gray-50 flex flex-col shrink-0">
            <div className="h-10 border-b border-gray-200 flex items-center justify-between px-2">
                <button
                    type="button"
                    onClick={() => onSelect(null)}
                    className={`text-xs font-medium px-2 py-1 rounded transition-colors ${!selectedNodeId ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                    {t('common.all')}
                </button>
                <button
                    type="button"
                    onClick={() => setCollapsed(true)}
                    className="p-1 text-gray-400 hover:text-gray-600 rounded transition-colors"
                    title={t('qa.sidebar.collapse')}
                >
                    <ChevronLeft size={16} />
                </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto py-1">
                {loading ? (
                    <div className="px-3 py-4 text-xs text-gray-400 text-center">{t('common.loading')}</div>
                ) : tree.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-gray-400 text-center">{t('qa.sidebar.empty')}</div>
                ) : (
                    (() => {
                        const rootDups = buildSidebarDups(tree);
                        return tree.map(node => (
                            <TreeNodeItem
                                key={node.id}
                                node={node}
                                depth={0}
                                dupNames={rootDups}
                                selectedNodeId={selectedNodeId}
                                onSelect={onSelect}
                                expandedKeys={expandedKeys}
                                onToggleExpand={onToggleExpand}
                            />
                        ));
                    })()
                )}
            </div>
        </div>
    );
};

export default QAModuleTreeSidebar;
