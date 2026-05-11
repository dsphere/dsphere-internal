import React from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, FolderOpen } from 'lucide-react';
import {
  parseMenuJsonToRootRecord,
  parseStrategyJsonToArray,
  getMenuJsonNodeByCatalogId,
  getStrategyJsonNodeByCatalogId,
  type ResourceCatalogTreeNode,
} from '../../../utils/resourceVersionMenuStrategyParse';
import { ProductStructureCatalogTreeBranch, firstNodeId } from './ProductStructureCatalogTree';
import { type MenuTableRow, type StrategyTableRow, buildMenuTableRows, buildStrategyTableRows } from './ProductStructureNodeHelpers';

type Translator = (key: string) => string;

interface ProductStructureStructuredViewProps {
  t: Translator;
  activeTab: string;
  raw: unknown;
  dataVersion?: string;
  menuTabQaCatalogLayout: boolean;
  selectedMenuCatalogNodeId: string | null;
  menuCatalogTreeNodes: ResourceCatalogTreeNode[];
  menuTableSearchKeyword: string;
  setMenuTableSearchKeyword: (value: string) => void;
  isMenuCatalogCollapsed: boolean;
  setIsMenuCatalogCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  expandedMenuCatalogNodeIds: Set<string>;
  setExpandedMenuCatalogNodeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setSelectedMenuCatalogNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  onOpenCreateMenuNodeDrawer: (parentCatalogNodeId: string | null) => void;
  onOpenEditMenuNodeDrawer: (row: MenuTableRow) => void;
  selectedMenuKey: string;
  setSelectedMenuKey: React.Dispatch<React.SetStateAction<string>>;
  selectedStrategyCatalogNodeId: string | null;
  strategyCatalogTreeNodes: ResourceCatalogTreeNode[];
  strategyTableSearchKeyword: string;
  setStrategyTableSearchKeyword: (value: string) => void;
  isStrategyCatalogCollapsed: boolean;
  setIsStrategyCatalogCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  expandedStrategyCatalogNodeIds: Set<string>;
  setExpandedStrategyCatalogNodeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setSelectedStrategyCatalogNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  onOpenCreateStrategyNodeDrawer: (parentCatalogNodeId: string | null) => void;
  onOpenEditStrategyNodeDrawer: (row: StrategyTableRow) => void;
  selectedStrategyIndex: number;
  setSelectedStrategyIndex: React.Dispatch<React.SetStateAction<number>>;
}

export default function ProductStructureStructuredView(props: ProductStructureStructuredViewProps): React.ReactElement | null {
  const {
    t,
    activeTab,
    raw,
    dataVersion,
    menuTabQaCatalogLayout,
    selectedMenuCatalogNodeId,
    menuCatalogTreeNodes,
    menuTableSearchKeyword,
    setMenuTableSearchKeyword,
    isMenuCatalogCollapsed,
    setIsMenuCatalogCollapsed,
    expandedMenuCatalogNodeIds,
    setExpandedMenuCatalogNodeIds,
    setSelectedMenuCatalogNodeId,
    onOpenCreateMenuNodeDrawer,
    onOpenEditMenuNodeDrawer,
    selectedMenuKey,
    setSelectedMenuKey,
    selectedStrategyCatalogNodeId,
    strategyCatalogTreeNodes,
    strategyTableSearchKeyword,
    setStrategyTableSearchKeyword,
    isStrategyCatalogCollapsed,
    setIsStrategyCatalogCollapsed,
    expandedStrategyCatalogNodeIds,
    setExpandedStrategyCatalogNodeIds,
    setSelectedStrategyCatalogNodeId,
    onOpenCreateStrategyNodeDrawer,
    onOpenEditStrategyNodeDrawer,
    selectedStrategyIndex,
    setSelectedStrategyIndex,
  } = props;

  if (activeTab === 'menu') {
    if (raw == null || raw === '') {
      return <div className="text-gray-500 p-4">{t('license.detail.noData')}</div>;
    }
    const menuRecord = parseMenuJsonToRootRecord(raw);
    if (!menuRecord || Object.keys(menuRecord).length === 0) {
      return (
        <div className="p-6 text-center text-gray-600 border border-amber-200 rounded-lg bg-amber-50/40 text-sm">
          {t('license.detail.menuParseError')}
        </div>
      );
    }
    if (menuTabQaCatalogLayout) {
      const selectedNodeId = selectedMenuCatalogNodeId || firstNodeId(menuCatalogTreeNodes);
      const selectedNode = selectedNodeId ? getMenuJsonNodeByCatalogId(raw, selectedNodeId) : undefined;
      const menuTableRows = selectedNode === undefined || !selectedNodeId
        ? []
        : buildMenuTableRows(selectedNode, selectedNodeId);
      const normalizedMenuTableSearchKeyword = menuTableSearchKeyword.trim().toLowerCase();
      const filteredMenuTableRows = normalizedMenuTableSearchKeyword
        ? menuTableRows.filter((row) => {
          const fields = [row.name, row.uid, row.description, row.parentUid];
          return fields.some((field) => field.toLowerCase().includes(normalizedMenuTableSearchKeyword));
        })
        : menuTableRows;
      return (
        <div className="flex flex-1 min-h-0 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className={`${isMenuCatalogCollapsed ? 'w-14 min-w-[3.5rem]' : 'w-80 min-w-[18rem]'} border-r border-gray-200 flex flex-col shrink-0 bg-gray-50 transition-all duration-200`}>
            <div className="p-4 border-b border-gray-200 bg-white flex items-center justify-between gap-2">
              {!isMenuCatalogCollapsed ? (
                <h2 className="font-semibold text-gray-700 truncate">
                  {t('license.detail.productStructureCatalogTitle') || 'Product Structure Catalog'}
                </h2>
              ) : (
                <FolderOpen size={16} className="text-gray-500 shrink-0" />
              )}
              <div className="flex items-center gap-1">
                {!isMenuCatalogCollapsed ? (
                  <button
                    type="button"
                    onClick={() => onOpenCreateMenuNodeDrawer(selectedNodeId || null)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-200 text-gray-700 hover:bg-gray-50 transition-colors text-xs font-medium"
                    title={t('license.detail.menuCatalog.addNode') || 'Add Node'}
                  >
                    <Plus size={12} />
                    {t('license.detail.menuCatalog.addNode') || 'Add Node'}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setIsMenuCatalogCollapsed((prev) => !prev)}
                  className="p-1.5 rounded hover:bg-gray-100 text-gray-600 transition-colors"
                  title={isMenuCatalogCollapsed
                    ? (t('license.detail.menuCatalog.expand') || 'Expand Catalog')
                    : (t('license.detail.menuCatalog.collapse') || 'Collapse Catalog')}
                >
                  {isMenuCatalogCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </button>
              </div>
            </div>
            {!isMenuCatalogCollapsed ? (
              <div className="flex-1 min-h-0 overflow-y-auto p-2">
                {menuCatalogTreeNodes.length === 0 ? (
                  <div className="p-2 text-sm text-gray-400">
                    {t('qa.modules.catalog.treesEmpty') || t('license.detail.noMenuConfig')}
                  </div>
                ) : (
                  <div role="tree" aria-label={t('license.detail.tabs.menu') || 'Menu'} className="space-y-0.5">
                    <ProductStructureCatalogTreeBranch
                      nodes={menuCatalogTreeNodes}
                      depth={0}
                      expandedKeys={expandedMenuCatalogNodeIds}
                      onToggleNode={(nodeId) => {
                        setExpandedMenuCatalogNodeIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(nodeId)) next.delete(nodeId);
                          else next.add(nodeId);
                          return next;
                        });
                      }}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={setSelectedMenuCatalogNodeId}
                    />
                  </div>
                )}
              </div>
            ) : null}
          </div>
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {!selectedNodeId ? (
              <div className="flex-1 flex items-center justify-center text-gray-400 text-sm px-6 text-center">
                {t('qa.modules.resourceVersions.selectHint') || t('license.detail.selectMenuGroup')}
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col bg-white">
                <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
                  <div className="min-w-0 w-full md:w-auto">
                    <h3 className="text-sm font-semibold text-gray-800">
                      {t('qa.modules.detail.selectedTitle') || 'Selected Node Detail'}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                      <span title={dataVersion}>{dataVersion}</span>
                      <span className="mx-1.5 text-gray-300" aria-hidden>·</span>
                      <span className="text-blue-600 font-medium">{t('qa.modules.catalog.menuTree') || t('license.detail.tabs.menu')}</span>
                    </p>
                  </div>
                  <div className="relative w-full md:w-80">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                      type="text"
                      value={menuTableSearchKeyword}
                      onChange={(e) => setMenuTableSearchKeyword(e.target.value)}
                      placeholder={t('license.detail.menuTable.searchPlaceholder') || 'Search menu rows...'}
                      className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto flex-1 min-h-0">
                  {selectedNode === undefined ? (
                    <div className="flex items-center justify-center h-full text-sm text-red-600 px-6">
                      {t('qa.modules.detail.nodeNotFound') || t('common.loadFailed')}
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                          <th className="px-6 py-4 font-medium">{t('license.detail.table.name')}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.menuUid')}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.menuDescription')}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.menuTable.column.parent') || 'Parent UID'}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.menuTable.column.children') || 'Children'}</th>
                          <th className="px-6 py-4 font-medium w-24">{t('common.actions') || 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredMenuTableRows.length === 0 ? (
                          <tr>
                            <td className="px-6 py-12 text-center text-gray-500" colSpan={6}>
                              {t('license.detail.menuTable.empty') || t('license.detail.noData')}
                            </td>
                          </tr>
                        ) : (
                          filteredMenuTableRows.map((row) => (
                            <tr key={row.key} className="transition-colors hover:bg-blue-50/30 group">
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-2 min-w-0" style={{ paddingLeft: `${Math.max(row.level - 1, 0) * 16}px` }}>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
                                    L{row.level}
                                  </span>
                                  <span className="font-semibold text-gray-800 truncate" title={row.name}>
                                    {row.name}
                                  </span>
                                </div>
                              </td>
                              <td className="px-6 py-4 text-xs font-mono text-gray-600 break-all">{row.uid}</td>
                              <td className="px-6 py-4 text-sm text-gray-600">{row.description}</td>
                              <td className="px-6 py-4 text-xs font-mono text-gray-500 break-all">{row.parentUid}</td>
                              <td className="px-6 py-4 text-sm text-gray-600">{row.childCount}</td>
                              <td className="px-6 py-4">
                                <button
                                  type="button"
                                  onClick={() => onOpenEditMenuNodeDrawer(row)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-gray-600 border border-gray-200 rounded hover:bg-gray-50 transition-colors opacity-0 group-hover:opacity-100"
                                  title={t('common.edit') || 'Edit'}
                                >
                                  <Pencil size={12} />
                                  {t('common.edit') || 'Edit'}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }
    const keys = Object.keys(menuRecord);
    const activeKey = selectedMenuKey && keys.includes(selectedMenuKey) ? selectedMenuKey : keys[0];
    const activeMenu = menuRecord[activeKey];

    const renderMenuTree = (items: any[]): React.ReactElement | null => {
      if (!items || !Array.isArray(items) || items.length === 0) return null;

      return (
        <ul className="pl-6 border-l border-gray-100 ml-2 space-y-4">
          {items.map((item: any, idx: number) => (
            <li key={item.uid || idx} className="relative group">
              <div className="absolute -left-[25px] top-3 w-3 h-px bg-gray-200 group-hover:bg-blue-300 transition-colors" />
              <div className="absolute -left-[29px] top-2.5 w-1.5 h-1.5 rounded-full bg-gray-300 border-2 border-white group-hover:bg-blue-500 transition-colors z-10" />

              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-gray-900">{item.name}</span>
                  <span className="text-xs text-gray-400 font-mono bg-gray-50 px-1.5 py-0.5 rounded border border-gray-100 group-hover:border-blue-100 group-hover:bg-blue-50 group-hover:text-blue-600 transition-colors select-all">
                    {item.uid}
                  </span>
                </div>
                {item.description && <p className="text-xs text-gray-500 mt-0.5">{item.description}</p>}
                {item.children && item.children.length > 0 && (
                  <div className="mt-2">
                    {renderMenuTree(item.children)}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      );
    };

    return (
      <div className="flex h-[600px] border rounded-lg bg-white overflow-hidden">
        <div className="w-1/4 border-r border-gray-200 bg-gray-50 overflow-y-auto">
          {keys.map((key) => {
            const item = menuRecord[key];
            const name = item?.name || key;
            const uid = item?.uid || key;
            const isActive = activeKey === key;

            return (
              <button
                key={key}
                onClick={() => setSelectedMenuKey(key)}
                className={`w-full text-left px-4 py-3 border-b border-gray-100 transition-colors flex flex-col gap-0.5 ${
                  isActive
                    ? 'bg-white border-l-4 border-l-blue-600 shadow-sm'
                    : 'hover:bg-gray-100 border-l-4 border-l-transparent'
                }`}
              >
                <span className={`text-sm font-medium truncate ${isActive ? 'text-blue-600' : 'text-gray-900'}`} title={name}>
                  {name}
                </span>
                <span className={`text-xs font-mono truncate ${isActive ? 'text-blue-400' : 'text-gray-500'}`} title={uid}>
                  {uid}
                </span>
              </button>
            );
          })}
        </div>

        <div className="w-3/4 overflow-y-auto bg-white">
          {activeMenu ? (
            <div className="flex flex-col h-full">
              <div className="p-4 border-b border-gray-100 bg-white sticky top-0 z-10 shadow-sm">
                <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                  {activeMenu.name}
                  <span className="text-xs font-normal text-gray-400 font-mono px-2 py-0.5 bg-gray-100 rounded-full">{activeMenu.uid}</span>
                </h3>
              </div>

              <div className="p-6">
                {Array.isArray(activeMenu.children) && activeMenu.children.length > 0 ? (
                  <div className="-ml-2">
                    {renderMenuTree(activeMenu.children)}
                  </div>
                ) : (
                  <div className="text-gray-500 text-sm p-8 text-center bg-gray-50 rounded-lg border border-dashed border-gray-200">
                    {t('license.detail.noMenuConfig')}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-gray-500">{t('license.detail.selectMenuGroup')}</div>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === 'strategy') {
    if (raw == null || raw === '') {
      return <div className="text-gray-500 p-4">{t('license.detail.noData')}</div>;
    }
    const strategies = parseStrategyJsonToArray(raw);
    if (menuTabQaCatalogLayout) {
      const selectedNodeId = selectedStrategyCatalogNodeId || firstNodeId(strategyCatalogTreeNodes);
      const selectedNode = selectedNodeId ? getStrategyJsonNodeByCatalogId(raw, selectedNodeId) : undefined;
      const strategyTableRows = selectedNode === undefined || !selectedNodeId
        ? []
        : buildStrategyTableRows(selectedNode, selectedNodeId);
      const normalizedStrategyTableSearchKeyword = strategyTableSearchKeyword.trim().toLowerCase();
      const filteredStrategyTableRows = normalizedStrategyTableSearchKeyword
        ? strategyTableRows.filter((row) => {
          const fields = [row.name, row.code, row.description, row.parentCode];
          return fields.some((field) => field.toLowerCase().includes(normalizedStrategyTableSearchKeyword));
        })
        : strategyTableRows;
      return (
        <div className="flex flex-1 min-h-0 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className={`${isStrategyCatalogCollapsed ? 'w-14 min-w-[3.5rem]' : 'w-80 min-w-[18rem]'} border-r border-gray-200 flex flex-col shrink-0 bg-gray-50 transition-all duration-200`}>
            <div className="p-4 border-b border-gray-200 bg-white flex items-center justify-between gap-2">
              {!isStrategyCatalogCollapsed ? (
                <h2 className="font-semibold text-gray-700 truncate">
                  {t('license.detail.productStructureCatalogTitle') || 'Product Structure Catalog'}
                </h2>
              ) : (
                <FolderOpen size={16} className="text-gray-500 shrink-0" />
              )}
              <div className="flex items-center gap-1">
                {!isStrategyCatalogCollapsed ? (
                  <button
                    type="button"
                    onClick={() => onOpenCreateStrategyNodeDrawer(selectedNodeId || null)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-200 text-gray-700 hover:bg-gray-50 transition-colors text-xs font-medium"
                    title={t('license.detail.menuCatalog.addNode') || 'Add Node'}
                  >
                    <Plus size={12} />
                    {t('license.detail.menuCatalog.addNode') || 'Add Node'}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setIsStrategyCatalogCollapsed((prev) => !prev)}
                  className="p-1.5 rounded hover:bg-gray-100 text-gray-600 transition-colors"
                  title={isStrategyCatalogCollapsed
                    ? (t('license.detail.menuCatalog.expand') || 'Expand Catalog')
                    : (t('license.detail.menuCatalog.collapse') || 'Collapse Catalog')}
                >
                  {isStrategyCatalogCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </button>
              </div>
            </div>
            {!isStrategyCatalogCollapsed ? (
              <div className="flex-1 min-h-0 overflow-y-auto p-2">
                {strategyCatalogTreeNodes.length === 0 ? (
                  <div className="p-2 text-sm text-gray-400">
                    {t('license.detail.noStrategyItems')}
                  </div>
                ) : (
                  <div role="tree" aria-label={t('license.detail.tabs.strategy') || 'Strategy'} className="space-y-0.5">
                    <ProductStructureCatalogTreeBranch
                      nodes={strategyCatalogTreeNodes}
                      depth={0}
                      expandedKeys={expandedStrategyCatalogNodeIds}
                      onToggleNode={(nodeId) => {
                        setExpandedStrategyCatalogNodeIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(nodeId)) next.delete(nodeId);
                          else next.add(nodeId);
                          return next;
                        });
                      }}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={setSelectedStrategyCatalogNodeId}
                    />
                  </div>
                )}
              </div>
            ) : null}
          </div>
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {!selectedNodeId ? (
              <div className="flex-1 flex items-center justify-center text-gray-400 text-sm px-6 text-center">
                {t('license.detail.selectStrategyType')}
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col bg-white">
                <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
                  <div className="min-w-0 w-full md:w-auto">
                    <h3 className="text-sm font-semibold text-gray-800">
                      {t('qa.modules.detail.selectedTitle') || 'Selected Node Detail'}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                      <span title={dataVersion}>{dataVersion}</span>
                      <span className="mx-1.5 text-gray-300" aria-hidden>·</span>
                      <span className="text-blue-600 font-medium">{t('license.detail.tabs.strategy') || 'Strategy'}</span>
                    </p>
                  </div>
                  <div className="relative w-full md:w-80">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                      type="text"
                      value={strategyTableSearchKeyword}
                      onChange={(e) => setStrategyTableSearchKeyword(e.target.value)}
                      placeholder={t('license.detail.strategyTable.searchPlaceholder') || 'Search strategy rows...'}
                      className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto flex-1 min-h-0">
                  {selectedNode === undefined ? (
                    <div className="flex items-center justify-center h-full text-sm text-red-600 px-6">
                      {t('qa.modules.detail.nodeNotFound') || t('common.loadFailed')}
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                          <th className="px-6 py-4 font-medium">{t('license.detail.table.name')}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.strategyTable.column.code') || 'Code'}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.strategyDescription') || 'Description'}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.strategyTable.column.parent') || 'Parent Code'}</th>
                          <th className="px-6 py-4 font-medium">{t('license.detail.menuTable.column.children') || 'Children'}</th>
                          <th className="px-6 py-4 font-medium w-24">{t('common.actions') || 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredStrategyTableRows.length === 0 ? (
                          <tr>
                            <td className="px-6 py-12 text-center text-gray-500" colSpan={6}>
                              {t('license.detail.strategyTable.empty') || t('license.detail.noData')}
                            </td>
                          </tr>
                        ) : (
                          filteredStrategyTableRows.map((row) => (
                            <tr key={row.key} className="transition-colors hover:bg-blue-50/30 group">
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-2 min-w-0" style={{ paddingLeft: `${Math.max(row.level - 1, 0) * 16}px` }}>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
                                    L{row.level}
                                  </span>
                                  <span className="font-semibold text-gray-800 truncate" title={row.name}>
                                    {row.name}
                                  </span>
                                </div>
                              </td>
                              <td className="px-6 py-4 text-xs font-mono text-gray-600 break-all">{row.code}</td>
                              <td className="px-6 py-4 text-sm text-gray-600">{row.description}</td>
                              <td className="px-6 py-4 text-xs font-mono text-gray-500 break-all">{row.parentCode}</td>
                              <td className="px-6 py-4 text-sm text-gray-600">{row.childCount}</td>
                              <td className="px-6 py-4">
                                <button
                                  type="button"
                                  onClick={() => onOpenEditStrategyNodeDrawer(row)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-gray-600 border border-gray-200 rounded hover:bg-gray-50 transition-colors opacity-0 group-hover:opacity-100"
                                  title={t('common.edit') || 'Edit'}
                                >
                                  <Pencil size={12} />
                                  {t('common.edit') || 'Edit'}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }
    const viewIdx = strategies.length === 0 ? 0 : Math.min(selectedStrategyIndex, strategies.length - 1);
    const activeStrategy = strategies[viewIdx];

    return (
      <div className="flex h-[600px] border rounded-lg bg-white overflow-hidden">
        <div className="min-w-[140px] max-w-[220px] w-1/4 shrink-0 border-r border-gray-200 bg-gray-50 overflow-y-auto">
          {strategies.map((strategy, idx) => {
            const isActive = viewIdx === idx;
            return (
              <button
                key={strategy.code || idx}
                onClick={() => setSelectedStrategyIndex(idx)}
                className={`w-full text-left px-3 py-2.5 border-b border-gray-100 transition-colors flex flex-col gap-0.5 min-w-0 ${
                  isActive
                    ? 'bg-white border-l-4 border-l-blue-600 shadow-sm'
                    : 'hover:bg-gray-100 border-l-4 border-l-transparent'
                }`}
              >
                <span className={`text-sm font-medium truncate ${isActive ? 'text-blue-600' : 'text-gray-900'}`} title={strategy.name}>
                  {strategy.name || strategy.code}
                </span>
                <span className={`text-[11px] font-mono truncate ${isActive ? 'text-blue-400' : 'text-gray-500'}`} title={strategy.code}>
                  {strategy.code}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 min-w-0 overflow-y-auto p-0">
          {activeStrategy ? (
            <div className="flex flex-col h-full">
              <div className="p-4 border-b border-gray-100 bg-white sticky top-0 z-10">
                <h3 className="text-lg font-semibold text-gray-800">
                  {activeStrategy.name}
                  <span className="ml-2 text-sm font-normal text-gray-500">({activeStrategy.children?.length || 0} {t('license.detail.items')})</span>
                </h3>
                <div className="text-[11px] text-gray-400 font-mono mt-1">{activeStrategy.code}</div>
              </div>

              <div className="p-4">
                {Array.isArray(activeStrategy.children) && activeStrategy.children.length > 0 ? (
                  <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-[140px] max-w-[180px]">{t('license.detail.table.name')}</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('license.detail.strategyDescription') || '描述'}</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Code</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {activeStrategy.children.map((child: any, cIdx: number) => (
                          <tr key={child.code || cIdx} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-4 text-sm font-medium text-gray-900 w-[140px] max-w-[180px]">{child.name}</td>
                            <td className="px-4 py-4 text-sm text-gray-600">{child.description ?? '—'}</td>
                            <td className="px-4 py-4 text-[11px] text-gray-500 font-mono break-all">{child.code}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-gray-500 text-sm p-4 text-center bg-gray-50 rounded-lg">{t('license.detail.noStrategyItems')}</div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-gray-500">{t('license.detail.selectStrategyType')}</div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
