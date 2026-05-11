import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { getVibeAgentLogoUrl } from './VibeAgentBrand';

export interface CodeAgentOption {
    id: string;
    name?: string | null;
    deviceName?: string | null;
    logoUrl?: string | null;
    agentType?: string | null;
}

interface CodeAgentSelectProps {
    agents: CodeAgentOption[];
    selectedIds: string[];
    onChange: (selectedIds: string[]) => void;
    selectionMode?: 'single' | 'multiple';
    disabled?: boolean;
    placeholder?: string;
    label?: string;
    showLabel?: boolean;
}

const normalizeLogoUrl = (raw: string | null | undefined): string => {
    const v = String(raw || '').trim();
    if (!v) return '';
    if (!v.startsWith('/')) return v;
    if (typeof window === 'undefined') return v;
    return `${window.location.origin}${v}`;
};

const resolveAgentDisplay = (agent: CodeAgentOption) => {
    const name = String(agent?.name || agent?.id || '').trim() || 'Unknown Agent';
    const deviceName = String(agent?.deviceName || '').trim();
    const logo = normalizeLogoUrl(agent?.logoUrl) || getVibeAgentLogoUrl(String(agent?.agentType || '').trim());
    return { name, deviceName, logo };
};

const CodeAgentSelect: React.FC<CodeAgentSelectProps> = ({
    agents,
    selectedIds,
    onChange,
    selectionMode = 'single',
    disabled = false,
    placeholder = 'Select code agent',
    label = 'Code Agent',
    showLabel = true,
}) => {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLDivElement>(null);
    const normalizedSelected = (selectedIds || []).map((id) => String(id));
    const selectedSet = new Set(normalizedSelected);
    const selectedAgents = agents.filter((agent) => selectedSet.has(String(agent.id)));

    useEffect(() => {
        if (!open) return;
        const onClickOutside = (event: MouseEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onClickOutside);
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, [open]);

    const toggleAgent = (id: string) => {
        const agentId = String(id);
        const isSelected = selectedSet.has(agentId);
        let nextIds: string[] = [];
        if (selectionMode === 'single') {
            nextIds = isSelected ? [] : [agentId];
            setOpen(false);
        } else {
            nextIds = isSelected
                ? normalizedSelected.filter((rowId) => rowId !== agentId)
                : [...normalizedSelected, agentId];
        }
        onChange(nextIds);
    };

    return (
        <div>
            {showLabel ? <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label> : null}
            <div className="relative" ref={wrapRef}>
                <button
                    type="button"
                    onClick={() => !disabled && setOpen((prev) => !prev)}
                    disabled={disabled}
                    className={`w-full border border-gray-200 rounded-lg px-3 py-2.5 text-left bg-white flex items-center justify-between transition-colors ${disabled ? 'opacity-60 cursor-not-allowed bg-gray-50' : 'hover:border-blue-400'}`}
                >
                    {selectedAgents.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 min-w-0">
                            {selectedAgents.map((agent) => {
                                const view = resolveAgentDisplay(agent);
                                return (
                                    <div key={String(agent.id)} className={`flex items-center gap-1.5 min-w-0 ${selectionMode === 'single' ? '' : 'bg-blue-50 text-blue-700 rounded px-2 py-1'}`}>
                                        {view.logo ? (
                                            <img
                                                src={view.logo}
                                                alt={view.name}
                                                className="w-5 h-5 rounded object-cover border border-gray-200 shrink-0"
                                            />
                                        ) : (
                                            <span className="w-5 h-5 rounded bg-gray-100 border border-gray-200 shrink-0" />
                                        )}
                                        <span className="text-sm text-gray-800 truncate max-w-[200px]">
                                            {view.name}
                                            {view.deviceName ? <span className="text-gray-500"> · {view.deviceName}</span> : null}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <span className="text-sm text-gray-400">{placeholder}</span>
                    )}
                    <ChevronDown size={16} className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>

                {open && !disabled ? (
                    <div className="absolute top-full left-0 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-64 overflow-y-auto">
                        <button
                            type="button"
                            className="w-full px-3 py-2.5 text-left hover:bg-gray-50 text-sm text-gray-500 border-b border-gray-100"
                            onClick={() => {
                                onChange([]);
                                setOpen(false);
                            }}
                        >
                            Clear selection
                        </button>
                        {!agents.length ? (
                            <div className="p-3 text-sm text-gray-400 text-center">No code agent available</div>
                        ) : (
                            agents.map((agent) => {
                                const id = String(agent.id);
                                const isSelected = selectedSet.has(id);
                                const view = resolveAgentDisplay(agent);
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        data-testid={`code-agent-option-${id}`}
                                        className={`w-full px-3 py-2.5 text-left flex items-center gap-2 hover:bg-blue-50 ${isSelected ? 'bg-blue-50' : ''}`}
                                        onClick={() => toggleAgent(id)}
                                    >
                                        {view.logo ? (
                                            <img
                                                src={view.logo}
                                                alt={view.name}
                                                className="w-5 h-5 rounded object-cover border border-gray-200 shrink-0"
                                            />
                                        ) : (
                                            <span className="w-5 h-5 rounded bg-gray-100 border border-gray-200 shrink-0" />
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <div className="text-sm text-gray-800 truncate">{view.name}</div>
                                            <div className="text-xs text-gray-500 truncate">{view.deviceName || 'No Device Name'}</div>
                                        </div>
                                        {isSelected ? <Check size={14} className="text-blue-600 shrink-0" /> : null}
                                    </button>
                                );
                            })
                        )}
                    </div>
                ) : null}
            </div>
        </div>
    );
};

export default CodeAgentSelect;
