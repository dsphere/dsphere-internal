import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Search, Command, Clock, FileText, Loader2 } from 'lucide-react';
import { useLanguage } from '../contexts/useLanguage';
import { useAuth } from '../contexts/useAuth';
import {
  canSeeNavUi,
  canAccessCustomerModuleNav,
  canAccessOkrNav,
  canSeeCapacityAssessmentNav,
} from '../utils/accessControl';
import { UI_NAV } from '../constants/permissions';
import { api } from '../services/api';
import UiButton from './uicontrols/UiButton';
import PlainTextInput from './uicontrols/PlainTextInput';

interface QuickCommandPaletteProps {
  enabled: boolean;
}

interface CommandItem {
  id: string;
  label: string;
  path: string;
  section: 'recent' | 'page' | 'entity';
  type?: string;
}

const ENTITY_TYPE_LABEL_KEYS: Record<string, string> = {
  ticket: 'app.commandPalette.entityType.ticket',
  customer: 'app.commandPalette.entityType.customer',
  rdtask: 'app.commandPalette.entityType.rdtask',
  qa: 'app.commandPalette.entityType.qa',
  knowledge: 'app.commandPalette.entityType.knowledge',
  requirement: 'app.commandPalette.entityType.requirement',
};

const QuickCommandPalette: React.FC<QuickCommandPaletteProps> = ({ enabled }) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentItems, setRecentItems] = useState<CommandItem[]>([]);
  const [entityResults, setEntityResults] = useState<CommandItem[]>([]);
  const [entityLoading, setEntityLoading] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pageCommands: CommandItem[] = useMemo(() => {
    const u = user as any;
    if (!u) return [];
    const items: CommandItem[] = [];

    const add = (command: Omit<CommandItem, 'section'>, navKey: string) => {
      if (canSeeNavUi(u, navKey)) items.push({ ...command, section: 'page' });
    };

    add({ id: 'home', label: t('sidebar.home') || 'Home', path: '/home' }, UI_NAV.HOME);
    add({ id: 'dashboard', label: t('sidebar.dashboard'), path: '/dashboard' }, UI_NAV.DASHBOARD);
    if (canAccessCustomerModuleNav(u)) {
      items.push({ id: 'customers', label: t('sidebar.customers'), path: '/customers', section: 'page' });
    }
    add({ id: 'sales', label: t('sidebar.sales'), path: '/sales' }, UI_NAV.SALES);
    add({ id: 'projects', label: t('sidebar.projects'), path: '/salesprojects' }, UI_NAV.SALES_PROJECTS);
    if (canSeeCapacityAssessmentNav(u)) {
      items.push({ id: 'capacity-assessment', label: t('sidebar.capacityAssessment'), path: '/capacity-assessment', section: 'page' });
    }
    add({ id: 'product', label: t('sidebar.productRoadmap'), path: '/product' }, UI_NAV.PRODUCT_ROADMAP);
    add({ id: 'qa', label: t('sidebar.qa'), path: '/qa' }, UI_NAV.QA);
    add({ id: 'rdprojects', label: t('sidebar.rdProjects'), path: '/rdprojects' }, UI_NAV.RD_PROJECTS);
    add({ id: 'tickets', label: t('sidebar.tickets'), path: '/tickets' }, UI_NAV.TICKETS);
    add({ id: 'knowledge', label: t('sidebar.knowledge'), path: '/knowledge' }, UI_NAV.KNOWLEDGE);
    add({ id: 'knowledge-new', label: t('knowledge.create') || 'New Knowledge Entry', path: '/knowledge/new' }, UI_NAV.KNOWLEDGE);
    add({ id: 'knowledge-search', label: t('knowledge.advancedSearch') || 'Knowledge Search', path: '/knowledge/search' }, UI_NAV.KNOWLEDGE);
    add({ id: 'recruitment', label: t('sidebar.recruitment'), path: '/recruitment' }, UI_NAV.RECRUITMENT);
    add({ id: 'hr', label: 'HR Management', path: '/hr' }, UI_NAV.HR);
    if (canAccessOkrNav(u)) {
      items.push({ id: 'okr', label: t('sidebar.okrManagement') || 'OKR Management', path: '/hr-okr', section: 'page' });
    }
    add({ id: 'expense', label: t('sidebar.expense'), path: '/expense/claims' }, UI_NAV.EXPENSE);
    add({ id: 'members', label: t('sidebar.members'), path: '/members' }, UI_NAV.MEMBERS);
    add({ id: 'email', label: t('sidebar.email') || 'Email', path: '/email' }, UI_NAV.EMAIL);
    add({ id: 'settings', label: t('sidebar.settings'), path: '/settings' }, UI_NAV.SETTINGS);
    add({ id: 'skill-marketplace', label: t('sidebar.skillMarketplace') || 'Skill Marketplace', path: '/skill-marketplace' }, UI_NAV.SKILL_MARKETPLACE);
    items.push({ id: 'profile', label: t('app.profile'), path: '/profile', section: 'page' });
    return items;
  }, [t, user]);

  const loadRecentItems = useCallback(async () => {
    try {
      const items = await api.getRecentItems(8);
      setRecentItems(
        (items || []).map((r: any) => ({
          id: `recent-${r.entityType}-${r.entityId}`,
          label: r.title || `${r.entityType} ${r.entityId}`,
          path: r.url || '/',
          section: 'recent' as const,
          type: r.entityType,
        })),
      );
    } catch {
      setRecentItems([]);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadRecentItems();
      setEntityResults([]);
    }
  }, [isOpen, loadRecentItems]);

  useEffect(() => {
    if (!isOpen) return;
    const q = query.trim();
    if (!q || q.length < 2) {
      setEntityResults([]);
      setEntityLoading(false);
      return;
    }
    setEntityLoading(true);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(async () => {
      try {
        const results = await api.globalSearch(q);
        setEntityResults(
          (results || []).map((r: any) => ({
            id: `entity-${r.type}-${r.id}`,
            label: r.title,
            path: r.url || '/',
            section: 'entity' as const,
            type: r.type,
          })),
        );
      } catch {
        setEntityResults([]);
      } finally {
        setEntityLoading(false);
      }
    }, 300);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query, isOpen]);

  const filteredPages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return pageCommands.filter(
      (cmd) => cmd.label.toLowerCase().includes(q) || cmd.path.toLowerCase().includes(q),
    );
  }, [pageCommands, query]);

  const allItems = useMemo(() => {
    if (!query.trim()) {
      return [...recentItems, ...pageCommands.slice(0, 8)];
    }
    return [...entityResults, ...filteredPages];
  }, [query, recentItems, pageCommands, entityResults, filteredPages]);

  useEffect(() => {
    setActiveIndex(0);
  }, [allItems.length]);

  const close = useCallback(() => {
    setIsOpen(false);
    setQuery('');
    setActiveIndex(0);
    setEntityResults([]);
  }, []);

  useEffect(() => {
    close();
  }, [location.pathname, close]);

  useEffect(() => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const isMac = navigator.platform.toLowerCase().includes('mac');
      const isCommandK = isMac && e.metaKey && e.key.toLowerCase() === 'k';
      const isCtrlK = !isMac && e.ctrlKey && e.key.toLowerCase() === 'k';
      if (isCommandK || isCtrlK) {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || (active as HTMLElement).isContentEditable)) {
          return;
        }
        e.preventDefault();
        setIsOpen((prev) => !prev);
        if (!isOpen) {
          setTimeout(() => {
            const input = document.getElementById('quick-command-input');
            if (input) (input as HTMLInputElement).focus();
          }, 0);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, isOpen]);

  useEffect(() => {
    if (!enabled || !isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [enabled, isOpen, close]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % Math.max(allItems.length, 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => {
        if (allItems.length === 0) return 0;
        return (prev - 1 + allItems.length) % allItems.length;
      });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (allItems.length === 0) return;
      const target = allItems[Math.min(activeIndex, allItems.length - 1)];
      if (target?.path) navigate(target.path);
      close();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  if (!user) return null;
  if (!isOpen) return null;

  const sectionLabel = (section: string) => {
    if (section === 'recent') return t('app.commandPalette.recent');
    if (section === 'entity') return t('app.commandPalette.results');
    return t('app.commandPalette.pages');
  };

  let lastSection = '';
  let globalIndex = -1;

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center pt-24 bg-black/40 backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="w-full max-w-xl mx-4 bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50">
          <div className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-gray-900 text-gray-100 text-xs font-mono gap-0.5">
            <Command size={14} className="mr-0.5" />
            <span>K</span>
          </div>
          <div className="flex-1 flex items-center gap-2">
            <Search size={16} className="text-gray-400" />
            <PlainTextInput
              id="quick-command-input"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('app.commandPalette.placeholder') || 'Search pages, tickets, customers, tasks...'}
              className="w-full bg-transparent border-0 outline-none text-sm text-gray-900 placeholder:text-gray-400"
            />
            {entityLoading && <Loader2 size={16} className="text-gray-400 animate-spin" />}
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {allItems.length === 0 && !entityLoading ? (
            <div className="px-4 py-6 text-sm text-gray-400 text-center">
              {t('app.commandPalette.noResults') || 'No matching results'}
            </div>
          ) : (
            <ul className="py-1">
              {allItems.map((cmd) => {
                globalIndex++;
                const idx = globalIndex;
                const showSectionHeader = cmd.section !== lastSection;
                lastSection = cmd.section;
                return (
                  <React.Fragment key={cmd.id}>
                    {showSectionHeader && (
                      <li className="px-4 pt-3 pb-1.5 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                        {sectionLabel(cmd.section)}
                      </li>
                    )}
                    <li>
                      <UiButton
                        onClick={() => {
                          navigate(cmd.path);
                          close();
                        }}
                        className={`w-full text-left px-4 py-2.5 text-sm flex items-center justify-between ${
                          idx === activeIndex ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          {cmd.section === 'recent' && <Clock size={14} className="text-gray-400 shrink-0" />}
                          {cmd.section === 'entity' && <FileText size={14} className="text-gray-400 shrink-0" />}
                          <span className="truncate">{cmd.label}</span>
                        </span>
                        <span className="ml-3 text-xs text-gray-400 font-mono truncate">
                          {cmd.type ? t(ENTITY_TYPE_LABEL_KEYS[cmd.type] || '') || cmd.type : cmd.path}
                        </span>
                      </UiButton>
                    </li>
                  </React.Fragment>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default QuickCommandPalette;
