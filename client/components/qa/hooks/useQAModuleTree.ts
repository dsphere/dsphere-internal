import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../../services/api';
import { ProductLine, QAModule, QAModulesResponse } from '../../../types';

export interface ModuleTreeNode {
    id: string;
    name: string;
    sourceUid: string | null;
    moduleNo: number | null;
    productLineId: string;
    productLineName: string;
    isProductLine: boolean;
    children: ModuleTreeNode[];
}

export interface UseQAModuleTreeReturn {
    tree: ModuleTreeNode[];
    loading: boolean;
    selectedNodeId: string | null;
    setSelectedNodeId: (id: string | null) => void;
    expandedKeys: Set<string>;
    toggleExpand: (key: string) => void;
    selectedModuleIds: string[];
    selectedProductLineId: string | null;
    isProductLineSelected: boolean;
}

function qaModuleToTreeNode(m: QAModule, productLineId: string, productLineName: string): ModuleTreeNode {
    return {
        id: m.id,
        name: m.name,
        sourceUid: m.sourceUid,
        moduleNo: m.moduleNo ?? null,
        productLineId,
        productLineName,
        isProductLine: false,
        children: (m.children || []).map(c => qaModuleToTreeNode(c, productLineId, productLineName)),
    };
}

function collectAllIds(node: ModuleTreeNode): string[] {
    const ids: string[] = [];
    if (!node.isProductLine) ids.push(node.id);
    for (const child of node.children) ids.push(...collectAllIds(child));
    return ids;
}

export const useQAModuleTree = (productLines: ProductLine[]) => {
    const [tree, setTree] = useState<ModuleTreeNode[]>([]);
    const [loading, setLoading] = useState(false);
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
    const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

    useEffect(() => {
        if (productLines.length === 0) {
            setTree([]);
            return;
        }
        let active = true;
        (async () => {
            setLoading(true);
            try {
                const roots = await Promise.all(
                    productLines.map(async (pl) => {
                        const res: QAModulesResponse = await api.getQAModules(pl.id).catch(() => ({
                            modules: [],
                            syncedVersionId: null,
                            latestBaselineVersionId: null,
                            needsSync: false
                        }));
                        const modules = (res.modules || []).map((m) => qaModuleToTreeNode(m, pl.id, pl.name));
                        if (modules.length === 0) return null;
                        return {
                            id: `pl_${pl.id}`,
                            name: pl.name,
                            sourceUid: null,
                            moduleNo: null,
                            productLineId: pl.id,
                            productLineName: pl.name,
                            isProductLine: true,
                            children: modules
                        } satisfies ModuleTreeNode;
                    })
                );
                const results = roots.filter((n): n is ModuleTreeNode => n !== null);
                if (active) {
                    setTree(results);
                    setExpandedKeys(new Set(results.map((n) => n.id)));
                }
            } catch {
                if (active) setTree([]);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, [productLines]);

    const toggleExpand = useCallback((key: string) => {
        setExpandedKeys(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });
    }, []);

    const selectedModuleIds = useMemo(() => {
        if (!selectedNodeId) return [];
        const findNode = (nodes: ModuleTreeNode[]): ModuleTreeNode | null => {
            for (const n of nodes) {
                if (n.id === selectedNodeId) return n;
                const found = findNode(n.children);
                if (found) return found;
            }
            return null;
        };
        const node = findNode(tree);
        if (!node) return [];
        return collectAllIds(node);
    }, [selectedNodeId, tree]);

    const selectedNode = useMemo(() => {
        if (!selectedNodeId) return null;
        const findNode = (nodes: ModuleTreeNode[]): ModuleTreeNode | null => {
            for (const n of nodes) {
                if (n.id === selectedNodeId) return n;
                const found = findNode(n.children);
                if (found) return found;
            }
            return null;
        };
        return findNode(tree);
    }, [selectedNodeId, tree]);

    const selectedProductLineId = useMemo(() => selectedNode?.productLineId ?? null, [selectedNode]);
    const isProductLineSelected = useMemo(() => selectedNode?.isProductLine ?? false, [selectedNode]);

    return {
        tree,
        loading,
        selectedNodeId,
        setSelectedNodeId,
        expandedKeys,
        toggleExpand,
        selectedModuleIds,
        selectedProductLineId,
        isProductLineSelected,
    } satisfies UseQAModuleTreeReturn;
};
