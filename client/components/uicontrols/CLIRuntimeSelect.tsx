import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import UserNameAvatar from './UserNameAvatar';

export interface CLIRuntimeOption {
    id: string;
    userName?: string | null;
    userAvatarUrl?: string | null;
    osType?: string | null;
    deviceName?: string | null;
    machineName?: string | null;
    macAddress?: string | null;
    status?: string | null;
}

interface CLIRuntimeSelectProps {
    runtimes: CLIRuntimeOption[];
    selectedIds: string[];
    onChange: (selectedIds: string[]) => void;
    selectionMode?: 'single' | 'multiple';
    disabled?: boolean;
    placeholder?: string;
    label?: string;
    showLabel?: boolean;
}

export function normalizeCliRuntimeOsType(osType: string | null | undefined): 'windows' | 'macos' | 'linux' {
    const v = String(osType || '').trim().toLowerCase();
    if (v === 'darwin' || v === 'mac' || v === 'macos') return 'macos';
    if (v === 'linux') return 'linux';
    return 'windows';
}

export function isCliRuntimeStatusOnline(status: string | null | undefined): boolean {
    return String(status || '').trim().toLowerCase() === 'online';
}

export const CliRuntimeOsIcon: React.FC<{ os: 'windows' | 'macos' | 'linux'; size?: number }> = ({ os, size = 14 }) => {
    if (os === 'windows') {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
                <path d="M3 5.548l7.206-0.98v6.953H3V5.548z" fill="#0078D4" />
                <path d="M11.2 4.46L21 3v8.521h-9.8V4.46z" fill="#0078D4" />
                <path d="M11.2 12.479H21V21l-9.8-1.375V12.479z" fill="#0078D4" />
                <path d="M3 12.479h7.206v6.87L3 18.441V12.479z" fill="#0078D4" />
            </svg>
        );
    }
    if (os === 'macos') {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
                <path d="M18.71 19.5c-0.83 1.24-1.71 2.45-3.05 2.47-1.34 0.03-1.77-0.79-3.29-0.79-1.53 0-2 0.77-3.27 0.82-1.31 0.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c0.87-1.52 2.43-2.48 4.12-2.51 1.28-0.02 2.5 0.87 3.29 0.87 0.78 0 2.26-1.07 3.8-0.91 0.65 0.03 2.47 0.26 3.64 1.98-0.09 0.06-2.17 1.28-2.15 3.81 0.03 3.02 2.65 4.03 2.68 4.04-0.03 0.08-0.42 1.44-1.38 2.83M13 3.5c0.73-0.83 1.94-1.46 2.94-1.5 0.13 1.17-0.34 2.35-1.04 3.19-0.69 0.84-1.83 1.5-2.95 1.42-0.15-1.15 0.41-2.35 1.05-3.11z" fill="#555555" />
            </svg>
        );
    }
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
            <path d="M12.504 0c-0.155 0-0.312 0.015-0.47 0.043C8.082 0.693 5.424 2.457 5.424 5.235c0 2.068 1.193 3.607 3.472 4.586-1.188 0.617-2.062 1.265-2.614 1.95-0.756 0.935-1.136 2.065-1.136 3.386 0 2.696 1.928 4.843 5.37 4.843 3.3 0 5.904-2.052 5.904-5.043 0-1.404-0.456-2.543-1.356-3.398-0.678-0.638-1.543-1.076-2.608-1.41l-1.97-0.606c-1.246-0.385-1.87-0.916-1.87-1.592 0-0.874 0.81-1.524 2.11-1.524 1.532 0 2.492 0.795 2.492 2.014h3.156c0-2.673-1.88-4.441-5.47-4.441zm-0.358 12.052c1.428 0.416 2.146 1.058 2.146 1.925 0 1.128-0.978 1.938-2.336 1.938-1.52 0-2.454-0.826-2.454-2.164 0-0.864 0.45-1.47 1.33-1.802l1.314 0.103z" fill="#E95420" />
            <circle cx="12" cy="12" r="11" stroke="#E95420" strokeWidth="1" fill="none" />
        </svg>
    );
};

export const CliRuntimeOnlineIndicator: React.FC<{ online: boolean }> = ({ online }) => (
    <span
        className={`shrink-0 inline-block rounded-full ${online ? 'bg-green-400' : 'bg-gray-300'}`}
        style={{ width: 7, height: 7 }}
        title={online ? 'Online' : 'Offline'}
    />
);

/** Device + MAC label; matches runtime dropdown rows (`DeviceName-MAC`). */
export function cliRuntimeDeviceDisplayName(runtime: CLIRuntimeOption): string {
    const base = String(runtime.deviceName || runtime.machineName || runtime.id || '').trim();
    const mac = String(runtime.macAddress || '').trim();
    if (base && mac) return `${base}-${mac}`;
    return base;
}

const CLIRuntimeSelect: React.FC<CLIRuntimeSelectProps> = ({
    runtimes,
    selectedIds,
    onChange,
    selectionMode = 'single',
    disabled = false,
    placeholder = 'Select CLI runtime',
    label = 'CLI Runtime',
    showLabel = true,
}) => {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLDivElement>(null);
    const normalizedSelected = (selectedIds || []).map((id) => String(id));
    const selectedSet = new Set(normalizedSelected);
    const selectedRuntimes = runtimes.filter((runtime) => selectedSet.has(String(runtime.id)));

    // Online runtimes first, then offline, preserving original order within each group.
    const sortedRuntimes = useMemo(() => [
        ...runtimes.filter((r) => isCliRuntimeStatusOnline(r.status)),
        ...runtimes.filter((r) => !isCliRuntimeStatusOnline(r.status)),
    ], [runtimes]);

    const allIds = useMemo(() => sortedRuntimes.map((r) => String(r.id)), [sortedRuntimes]);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedSet.has(id));
    const someSelected = !allSelected && allIds.some((id) => selectedSet.has(id));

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

    const toggleRuntime = (id: string) => {
        const runtimeId = String(id);
        const isSelected = selectedSet.has(runtimeId);
        let nextIds: string[] = [];
        if (selectionMode === 'single') {
            nextIds = isSelected ? [] : [runtimeId];
            setOpen(false);
        } else {
            nextIds = isSelected
                ? normalizedSelected.filter((rowId) => rowId !== runtimeId)
                : [...normalizedSelected, runtimeId];
        }
        onChange(nextIds);
    };

    const toggleSelectAll = () => {
        onChange(allSelected ? [] : allIds);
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
                    {selectedRuntimes.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 min-w-0">
                            {selectedRuntimes.map((runtime) => {
                                const userName = String(runtime.userName || '').trim() || 'Unknown User';
                                const os = normalizeCliRuntimeOsType(runtime.osType);
                                const device = cliRuntimeDeviceDisplayName(runtime);
                                const online = isCliRuntimeStatusOnline(runtime.status);
                                return (
                                    <div key={String(runtime.id)} className={`flex items-center gap-1.5 min-w-0 ${selectionMode === 'single' ? '' : 'bg-blue-50 text-blue-700 rounded px-2 py-1'}`}>
                                        <CliRuntimeOnlineIndicator online={online} />
                                        <UserNameAvatar
                                            name={userName}
                                            avatarUrl={runtime.userAvatarUrl || undefined}
                                            avatarSize={18}
                                            textClassName="text-xs font-medium text-gray-800"
                                        />
                                        <span className="text-gray-400">-</span>
                                        <CliRuntimeOsIcon os={os} size={14} />
                                        <span className="text-xs text-gray-700 truncate max-w-[180px]">{device}</span>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <span className="text-sm text-gray-400">{placeholder}</span>
                    )}
                    <ChevronDown size={16} className={`text-gray-400 flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>

                {open && !disabled ? (
                    <div className="absolute top-full left-0 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-64 overflow-y-auto">
                        {!sortedRuntimes.length ? (
                            <div className="p-3 text-sm text-gray-400 text-center">No runtime available</div>
                        ) : (
                            <>
                                {selectionMode === 'multiple' ? (
                                    <button
                                        type="button"
                                        data-testid="cli-runtime-select-all"
                                        onClick={toggleSelectAll}
                                        className="w-full px-3 py-2 flex items-center gap-2 text-left border-b border-gray-100 hover:bg-gray-50"
                                    >
                                        <span
                                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                                allSelected
                                                    ? 'bg-blue-600 border-blue-600'
                                                    : someSelected
                                                        ? 'bg-blue-100 border-blue-400'
                                                        : 'border-gray-300'
                                            }`}
                                        >
                                            {allSelected ? (
                                                <Check size={10} className="text-white" />
                                            ) : someSelected ? (
                                                <span className="w-2 h-0.5 bg-blue-500 rounded-full" />
                                            ) : null}
                                        </span>
                                        <span className="text-sm font-medium text-gray-700">
                                            {allSelected ? 'Deselect All' : 'Select All'}
                                        </span>
                                        <span className="text-xs text-gray-400 ml-auto">
                                            {sortedRuntimes.length} runtime{sortedRuntimes.length !== 1 ? 's' : ''}
                                        </span>
                                    </button>
                                ) : null}
                                {sortedRuntimes.map((runtime) => {
                                    const id = String(runtime.id);
                                    const isSelected = selectedSet.has(id);
                                    const userName = String(runtime.userName || '').trim() || 'Unknown User';
                                    const os = normalizeCliRuntimeOsType(runtime.osType);
                                    const device = cliRuntimeDeviceDisplayName(runtime);
                                    const online = isCliRuntimeStatusOnline(runtime.status);
                                    return (
                                        <button
                                            key={id}
                                            type="button"
                                            data-testid={`cli-runtime-option-${id}`}
                                            onClick={() => toggleRuntime(id)}
                                            className={`w-full px-3 py-2.5 flex items-center gap-2 text-left hover:bg-blue-50 ${isSelected ? 'bg-blue-50' : ''}`}
                                        >
                                            <CliRuntimeOnlineIndicator online={online} />
                                            <UserNameAvatar
                                                name={userName}
                                                avatarUrl={runtime.userAvatarUrl || undefined}
                                                avatarSize={22}
                                                textClassName="text-sm font-medium text-gray-900"
                                            />
                                            <span className="text-gray-400">-</span>
                                            <CliRuntimeOsIcon os={os} size={16} />
                                            <span className={`text-sm truncate flex-1 ${online ? 'text-gray-700' : 'text-gray-400'}`}>{device}</span>
                                            {!online ? (
                                                <span className="text-xs text-gray-400 shrink-0">Offline</span>
                                            ) : null}
                                            {isSelected ? <Check size={14} className="text-blue-600 shrink-0" /> : null}
                                        </button>
                                    );
                                })}
                            </>
                        )}
                    </div>
                ) : null}
            </div>
        </div>
    );
};

export default CLIRuntimeSelect;
