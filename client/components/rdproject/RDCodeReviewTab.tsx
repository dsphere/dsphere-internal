import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, FileText, FolderOpen, Loader2, Pencil, Plus, Upload } from 'lucide-react';
import { RDCodeReview, ProductRequirement } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import StandardCardList from '../uicontrols/StandardCardList';
import StandardDrawer from '../uicontrols/StandardDrawer';
import RichTextEditor from '../uicontrols/RichTextEditor';
import MemberSingleSelect, { Member } from '../uicontrols/MemberSingleSelect';
import ProductRequirementMultiSelect from '../uicontrols/ProductRequirementMultiSelect';
import ProductRequirementDrawer from '../productroadmap/Requirement/ProductRequirementDrawer';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

export interface RDCodeReviewToolbarApi {
    refresh: () => void;
    openNewReview: () => void;
    isOptionsLoading: boolean;
}

export interface RDCodeReviewTabProps {
    /** When true, omits inner StandardCardList title/search/actions; parent supplies those in its toolbar. */
    embedListInParentToolbar?: boolean;
    searchValue?: string;
    onSearchChange?: (value: string) => void;
    onSearchClear?: () => void;
    onToolbarApiChange?: (api: RDCodeReviewToolbarApi | null) => void;
}

interface FormState {
    id?: string;
    requirement: string;
    coderId: string;
    prompt: string;
    aiSummaryNotes: string;
    sourceFiles: string[];
    reviewerId: string;
    status: 'pending' | 'pass' | 'rejected';
    evaluationResult: string;
    conversationFolder: string;
}

const EMPTY_FORM: FormState = {
    requirement: '',
    coderId: '',
    prompt: '',
    aiSummaryNotes: '',
    sourceFiles: [],
    reviewerId: '',
    status: 'pending',
    evaluationResult: '',
    conversationFolder: ''
};

const cleanPreview = (value?: string) => {
    if (!value) return '-';
    const text = String(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return '-';
    return text.length > 90 ? `${text.slice(0, 90)}...` : text;
};

const escapeHtml = (value: string) => String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const textToRichHtml = (value: string) => {
    const escaped = escapeHtml(value || '');
    if (!escaped.trim()) return '';
    return escaped.replace(/\r?\n/g, '<br/>');
};

interface FileTreeNode {
    files: string[];
    children: Record<string, FileTreeNode>;
}

const createFileTree = (paths: string[]): FileTreeNode => {
    const root: FileTreeNode = { files: [], children: {} };
    for (const filePath of paths) {
        const parts = String(filePath || '').split('/').map((part) => part.trim()).filter(Boolean);
        if (parts.length === 0) continue;
        let node = root;
        for (let i = 0; i < parts.length - 1; i += 1) {
            const dir = parts[i];
            if (!node.children[dir]) node.children[dir] = { files: [], children: {} };
            node = node.children[dir];
        }
        node.files.push(parts[parts.length - 1]);
    }
    return root;
};

const getFileExtension = (filePath: string) => {
    const name = String(filePath || '').split('/').pop() || '';
    const idx = name.lastIndexOf('.');
    return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
};

type CodeLanguage =
    | 'javascript'
    | 'typescript'
    | 'java'
    | 'python'
    | 'sql'
    | 'json'
    | 'html'
    | 'css'
    | 'shell'
    | 'markdown'
    | 'text';

type CodeTokenType = 'plain' | 'comment' | 'string' | 'number' | 'keyword' | 'tag';

interface CodeToken {
    text: string;
    type: CodeTokenType;
}

const detectCodeLanguage = (filePath: string): CodeLanguage => {
    const ext = getFileExtension(filePath);
    if (['js', 'jsx', 'mjs', 'cjs'].includes(ext)) return 'javascript';
    if (['ts', 'tsx'].includes(ext)) return 'typescript';
    if (['java'].includes(ext)) return 'java';
    if (['py'].includes(ext)) return 'python';
    if (['sql'].includes(ext)) return 'sql';
    if (['json'].includes(ext)) return 'json';
    if (['html', 'htm', 'xml', 'vue'].includes(ext)) return 'html';
    if (['css', 'scss', 'less'].includes(ext)) return 'css';
    if (['sh', 'bash', 'zsh', 'ps1'].includes(ext)) return 'shell';
    if (['md', 'mdx'].includes(ext)) return 'markdown';
    return 'text';
};

const LANGUAGE_KEYWORDS: Record<CodeLanguage, string[]> = {
    javascript: ['const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'new', 'class', 'extends', 'import', 'from', 'export', 'default', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'true', 'false', 'null', 'undefined', 'typeof', 'instanceof', 'in', 'of', 'this', 'super'],
    typescript: [
        'abstract', 'any', 'as', 'asserts', 'async', 'await', 'bigint', 'boolean', 'break', 'case', 'catch', 'class', 'const',
        'constructor', 'continue', 'declare', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally',
        'for', 'from', 'function', 'get', 'if', 'implements', 'import', 'in', 'infer', 'instanceof', 'interface', 'is', 'keyof',
        'let', 'module', 'namespace', 'never', 'new', 'null', 'number', 'object', 'of', 'override', 'package', 'private',
        'protected', 'public', 'readonly', 'return', 'satisfies', 'set', 'static', 'string', 'super', 'switch', 'symbol', 'this',
        'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'unique', 'unknown', 'using', 'var', 'void', 'while', 'with', 'yield'
    ],
    java: [
        'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'do',
        'double', 'else', 'enum', 'extends', 'final', 'finally', 'float', 'for', 'if', 'implements', 'import', 'instanceof', 'int',
        'interface', 'long', 'native', 'new', 'null', 'package', 'private', 'protected', 'public', 'record', 'return', 'sealed',
        'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'true', 'try',
        'var', 'void', 'volatile', 'while'
    ],
    python: ['def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'try', 'except', 'finally', 'raise', 'import', 'from', 'as', 'with', 'lambda', 'yield', 'pass', 'break', 'continue', 'and', 'or', 'not', 'is', 'in', 'True', 'False', 'None'],
    sql: [
        'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'FULL', 'CROSS', 'ON', 'USING',
        'GROUP', 'BY', 'ORDER', 'LIMIT', 'OFFSET', 'FETCH', 'UNION', 'ALL', 'DISTINCT',
        'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'MERGE',
        'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'TABLE', 'VIEW', 'INDEX', 'SCHEMA', 'DATABASE',
        'AS', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'BETWEEN', 'EXISTS', 'ANY', 'SOME',
        'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'WITH', 'HAVING',
        'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'CAST'
    ],
    json: ['true', 'false', 'null'],
    html: [],
    css: ['display', 'position', 'color', 'background', 'border', 'padding', 'margin', 'width', 'height', 'font', 'grid', 'flex', 'absolute', 'relative', 'fixed'],
    shell: ['if', 'then', 'else', 'fi', 'for', 'while', 'do', 'done', 'case', 'esac', 'function', 'export', 'echo', 'cd', 'exit'],
    markdown: [],
    text: []
};

const tokenizeCodeLine = (line: string, language: CodeLanguage): CodeToken[] => {
    const content = String(line || '');
    if (!content) return [{ text: '', type: 'plain' }];

    if (language === 'html') {
        const tokens: CodeToken[] = [];
        const regex = /<\/?[a-zA-Z][^>]*>/g;
        let last = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(content)) !== null) {
            if (m.index > last) tokens.push({ text: content.slice(last, m.index), type: 'plain' });
            tokens.push({ text: m[0], type: 'tag' });
            last = regex.lastIndex;
        }
        if (last < content.length) tokens.push({ text: content.slice(last), type: 'plain' });
        return tokens.length > 0 ? tokens : [{ text: content, type: 'plain' }];
    }

    const keywords = LANGUAGE_KEYWORDS[language] || [];
    const keywordPattern = keywords.length > 0
        ? `\\b(?:${keywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`
        : '(?!)';
    const commentPattern = language === 'python' || language === 'shell'
        ? '(#.*$|\\/\\/.*$|\\/\\*.*\\*\\/)'
        : language === 'sql'
            ? '(--.*$|\\/\\*.*\\*\\/)'
            : '(\\/\\/.*$|\\/\\*.*\\*\\/)';
    const regex = new RegExp(`${commentPattern}|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`)|\\b\\d+(?:\\.\\d+)?\\b|${keywordPattern}`, language === 'sql' ? 'gi' : 'g');

    const tokens: CodeToken[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(content)) !== null) {
        if (m.index > last) tokens.push({ text: content.slice(last, m.index), type: 'plain' });
        const value = m[0];
        let type: CodeTokenType = 'keyword';
        if (/^(\/\/|#|--|\/\*)/.test(value)) type = 'comment';
        else if (/^["'`]/.test(value)) type = 'string';
        else if (/^\d/.test(value)) type = 'number';
        tokens.push({ text: value, type });
        last = regex.lastIndex;
    }
    if (last < content.length) tokens.push({ text: content.slice(last), type: 'plain' });
    return tokens.length > 0 ? tokens : [{ text: content, type: 'plain' }];
};

const tokenClassName = (type: CodeTokenType) => {
    if (type === 'comment') return 'text-slate-400 italic';
    if (type === 'string') return 'text-emerald-700';
    if (type === 'number') return 'text-amber-700';
    if (type === 'keyword') return 'text-indigo-700';
    if (type === 'tag') return 'text-blue-700';
    return 'text-gray-800';
};

/**
 * Windows/Chrome: inline font beats Tailwind arbitrary stacks that can fail to parse or lose to globals.
 * Avoid ui-monospace (not a real family on Windows — can fall back to proportional UI fonts).
 */
const DIFF_VIEW_MONO_STYLE: React.CSSProperties = {
    fontFamily: 'Consolas, "Lucida Console", "Courier New", Courier, monospace',
    fontSize: 12,
    lineHeight: 1.5,
    fontWeight: 400,
    letterSpacing: 0,
    wordSpacing: 0,
    fontStretch: 'normal',
    WebkitFontSmoothing: 'auto'
};

const DIFF_CODE_FONT = 'text-[12px] leading-[1.5] font-normal tracking-normal';

/**
 * "Before" snapshots often pick up thin/fullwidth Unicode (PDF, IME, bad exports) → huge gaps or tofu.
 * Remove zero-width / narrow spaces entirely; map fullwidth ASCII to ASCII.
 */
const sanitizeDiffLineForDisplay = (line: string) =>
    String(line || '')
        .replace(/\uFEFF/g, '')
        .replace(/\uFFFD/g, '')
        .replace(/[\u200B-\u200D\u2060\u00AD]/g, '')
        .replace(/\u00a0/g, ' ')
        // Hair/thin/narrow/figure spaces etc. (often sit between Latin letters)
        .replace(/[\u2000-\u200A\u202F\u205F]/g, '')
        .replace(/\u3000/g, ' ')
        // Fullwidth ! through ~ → ASCII (U+FF01–U+FF5E)
        .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
        // C1 / stray controls (keep tab)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

const formatSourceForDisplay = (filePath: string, rawContent: string) => {
    const ext = getFileExtension(filePath);
    const normalized = String(rawContent || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    if (ext === 'json') {
        try {
            return JSON.stringify(JSON.parse(normalized), null, 2);
        } catch {
            return normalized;
        }
    }
    return normalized;
};

const sanitizePathSegmentForStorage = (segment: string) => {
    const safe = String(segment || '')
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/_{2,}/g, '_');
    return safe || 'file';
};

const normalizeRelativeStoragePath = (inputPath: string) => {
    return String(inputPath || '')
        .replace(/\\/g, '/')
        .split('/')
        .map((part) => part.trim())
        .filter((part) => part && part !== '.' && part !== '..')
        .map(sanitizePathSegmentForStorage)
        .join('/');
};

interface DiffRow {
    leftLineNumber: number | null;
    rightLineNumber: number | null;
    leftContent: string;
    rightContent: string;
    type: 'unchanged' | 'removed' | 'added' | 'modified';
}

interface UnifiedDiffRow {
    leftLineNumber: number | null;
    rightLineNumber: number | null;
    marker: ' ' | '+' | '-';
    content: string;
    kind: 'context' | 'add' | 'remove';
}

const buildDiffRows = (leftText: string, rightText: string): DiffRow[] => {
    const leftLines = String(leftText || '').split('\n');
    const rightLines = String(rightText || '').split('\n');
    const rows: DiffRow[] = [];

    let i = 0;
    let j = 0;
    while (i < leftLines.length || j < rightLines.length) {
        const left = i < leftLines.length ? leftLines[i] : null;
        const right = j < rightLines.length ? rightLines[j] : null;

        if (left !== null && right !== null && left === right) {
            rows.push({
                leftLineNumber: i + 1,
                rightLineNumber: j + 1,
                leftContent: left,
                rightContent: right,
                type: 'unchanged'
            });
            i += 1;
            j += 1;
            continue;
        }

        const leftNext = i + 1 < leftLines.length ? leftLines[i + 1] : null;
        const rightNext = j + 1 < rightLines.length ? rightLines[j + 1] : null;

        if (left !== null && leftNext !== null && leftNext === right) {
            rows.push({
                leftLineNumber: i + 1,
                rightLineNumber: null,
                leftContent: left,
                rightContent: '',
                type: 'removed'
            });
            i += 1;
            continue;
        }

        if (right !== null && rightNext !== null && rightNext === left) {
            rows.push({
                leftLineNumber: null,
                rightLineNumber: j + 1,
                leftContent: '',
                rightContent: right,
                type: 'added'
            });
            j += 1;
            continue;
        }

        rows.push({
            leftLineNumber: left !== null ? i + 1 : null,
            rightLineNumber: right !== null ? j + 1 : null,
            leftContent: left ?? '',
            rightContent: right ?? '',
            type: left === null ? 'added' : right === null ? 'removed' : 'modified'
        });
        if (left !== null) i += 1;
        if (right !== null) j += 1;
    }

    return rows;
};

const buildUnifiedDiffRows = (rows: DiffRow[]): UnifiedDiffRow[] => {
    const unifiedRows: UnifiedDiffRow[] = [];
    for (const row of rows) {
        if (row.type === 'unchanged') {
            unifiedRows.push({
                leftLineNumber: row.leftLineNumber,
                rightLineNumber: row.rightLineNumber,
                marker: ' ',
                content: row.rightContent || row.leftContent || '',
                kind: 'context'
            });
            continue;
        }
        if (row.type === 'removed') {
            unifiedRows.push({
                leftLineNumber: row.leftLineNumber,
                rightLineNumber: null,
                marker: '-',
                content: row.leftContent || '',
                kind: 'remove'
            });
            continue;
        }
        if (row.type === 'added') {
            unifiedRows.push({
                leftLineNumber: null,
                rightLineNumber: row.rightLineNumber,
                marker: '+',
                content: row.rightContent || '',
                kind: 'add'
            });
            continue;
        }
        unifiedRows.push({
            leftLineNumber: row.leftLineNumber,
            rightLineNumber: null,
            marker: '-',
            content: row.leftContent || '',
            kind: 'remove'
        });
        unifiedRows.push({
            leftLineNumber: null,
            rightLineNumber: row.rightLineNumber,
            marker: '+',
            content: row.rightContent || '',
            kind: 'add'
        });
    }
    return unifiedRows;
};

const RDCodeReviewTab: React.FC<RDCodeReviewTabProps> = ({
    embedListInParentToolbar = false,
    searchValue: controlledSearchValue,
    onSearchChange,
    onSearchClear,
    onToolbarApiChange
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();

    const [loading, setLoading] = useState(true);
    const [items, setItems] = useState<RDCodeReview[]>([]);
    const [internalSearch, setInternalSearch] = useState('');
    const search = embedListInParentToolbar ? String(controlledSearchValue ?? '') : internalSearch;
    const setSearch = useCallback((value: string) => {
        if (embedListInParentToolbar) onSearchChange?.(value);
        else setInternalSearch(value);
    }, [embedListInParentToolbar, onSearchChange]);
    const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'pass' | 'rejected'>('all');
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [isUploadingConversation, setIsUploadingConversation] = useState(false);
    const [form, setForm] = useState<FormState>(EMPTY_FORM);
    const [members, setMembers] = useState<Member[]>([]);
    const [productRequirements, setProductRequirements] = useState<ProductRequirement[]>([]);
    const [isOptionsLoading, setIsOptionsLoading] = useState(false);
    const [hasLoadedOptions, setHasLoadedOptions] = useState(false);
    const [selectedRequirementIds, setSelectedRequirementIds] = useState<string[]>([]);
    const [selectedReview, setSelectedReview] = useState<RDCodeReview | null>(null);
    const [detailTab, setDetailTab] = useState<'CONTENT' | 'REQUIREMENTS' | 'PROMPT' | 'SUMMARY' | 'EVALUATION'>('CONTENT');
    const [selectedFilePath, setSelectedFilePath] = useState('');
    const [selectedBeforeFileContent, setSelectedBeforeFileContent] = useState('');
    const [selectedAfterFileContent, setSelectedAfterFileContent] = useState('');
    const [selectedFileLoading, setSelectedFileLoading] = useState(false);
    const [selectedFileError, setSelectedFileError] = useState('');
    const [isCatalogCollapsed, setIsCatalogCollapsed] = useState(false);
    const [isQuickUpdating, setIsQuickUpdating] = useState(false);
    const [isRejectDialogOpen, setIsRejectDialogOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [isRequirementDrawerOpen, setIsRequirementDrawerOpen] = useState(false);
    const [viewingRequirementId, setViewingRequirementId] = useState<string | undefined>(undefined);
    const diffScrollRef = useRef<HTMLDivElement | null>(null);

    const loadReviews = async () => {
        try {
            setLoading(true);
            const rows = await api.getRDCodeReviews({ status: statusFilter === 'all' ? '' : statusFilter });
            setItems(Array.isArray(rows) ? rows : []);
        } catch (error) {
            console.error('Failed to load code reviews', error);
            showNotification(t('rdproject.message.loadFailed'), 'error');
        } finally {
            setLoading(false);
        }
    };

    const loadOptions = async (force = false) => {
        if (!force && (hasLoadedOptions || isOptionsLoading)) return;
        try {
            setIsOptionsLoading(true);
            const options = await api.getRDCodeReviewOptions().catch(() => ({ members: [], requirements: [] }));
            setMembers(Array.isArray(options?.members) ? options.members : []);
            setProductRequirements(Array.isArray(options?.requirements) ? options.requirements : []);
            setHasLoadedOptions(true);
        } catch (error) {
            console.error('Failed to load code review options', error);
            showNotification(t('rdproject.message.loadFailed'), 'error');
        } finally {
            setIsOptionsLoading(false);
        }
    };

    useEffect(() => {
        void loadReviews();
    }, [statusFilter]);

    useEffect(() => {
        void loadOptions(false);
    }, []);

    const filteredItems = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return items;
        return items.filter((item) => {
            const source = [
                item.requirement,
                item.coderName,
                item.reviewerName,
                item.conversationFolder,
                item.status
            ].join(' ').toLowerCase();
            return source.includes(query);
        });
    }, [items, search]);

    const statusMeta = {
        pending: { label: t('rdproject.codeReview.status.pending') || 'Pending', className: 'bg-amber-100 text-amber-700 border border-amber-200' },
        pass: { label: t('rdproject.codeReview.status.pass') || 'Pass', className: 'bg-emerald-100 text-emerald-700 border border-emerald-200' },
        rejected: { label: t('rdproject.codeReview.status.rejected') || 'Rejected', className: 'bg-red-100 text-red-700 border border-red-200' }
    } as const;

    const openCreate = () => {
        setForm(EMPTY_FORM);
        setSelectedRequirementIds([]);
        setIsDrawerOpen(true);
    };

    const openEdit = (item: RDCodeReview) => {
        setForm({
            id: item.id,
            requirement: item.requirement || '',
            coderId: item.coderId || '',
            prompt: item.prompt || '',
            aiSummaryNotes: item.aiSummaryNotes || '',
            sourceFiles: Array.isArray(item.sourceFiles) ? item.sourceFiles : [],
            reviewerId: item.reviewerId || '',
            status: item.status || 'pending',
            evaluationResult: item.evaluationResult || '',
            conversationFolder: item.conversationFolder || ''
        });
        const requirementParts = String(item.requirement || '')
            .split('|')
            .map((part) => part.trim())
            .filter(Boolean);
        const matchedIds = productRequirements
            .filter((req) => requirementParts.includes(String(req.title || '').trim()))
            .map((req) => String(req.id));
        setSelectedRequirementIds(Array.isArray(item.requirementIds) && item.requirementIds.length > 0 ? item.requirementIds : matchedIds);
        setIsDrawerOpen(true);
    };

    const openDetail = (item: RDCodeReview) => {
        setSelectedReview(item);
        const sourceFiles = Array.isArray(item.sourceFiles) ? item.sourceFiles : [];
        setSelectedFilePath(sourceFiles[0] || '');
        setDetailTab('CONTENT');
        setIsCatalogCollapsed(false);
    };

    const closeDetail = () => {
        setSelectedReview(null);
        setSelectedFilePath('');
        setSelectedBeforeFileContent('');
        setSelectedAfterFileContent('');
        setSelectedFileError('');
        setIsRejectDialogOpen(false);
        setRejectReason('');
        setIsRequirementDrawerOpen(false);
        setViewingRequirementId(undefined);
    };

    const openRequirementReadonly = (requirementId?: string) => {
        const id = String(requirementId || '').trim();
        if (!id) return;
        setViewingRequirementId(id);
        setIsRequirementDrawerOpen(true);
    };

    const getMemberMeta = (memberId?: string, fallbackName?: string) => {
        const targetId = String(memberId || '').trim();
        const member = members.find((m) => String(m.id) === targetId);
        const displayName = member?.name || fallbackName || '-';
        return { displayName, avatarUrl: member?.avatarUrl };
    };

    const renderRichTextCell = (html?: string) => {
        const value = String(html || '').trim();
        if (!value) return <span className="text-sm text-gray-400">-</span>;
        return (
            <div
                className="prose prose-sm max-w-none text-gray-700 max-h-20 overflow-hidden [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1"
                dangerouslySetInnerHTML={{ __html: value }}
            />
        );
    };

    const handleFolderUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files || []);
        if (files.length === 0) return;

        const entries = files
            .map((file) => ({
                file,
                rawPath: String((file as any).webkitRelativePath || file.name || '').replace(/\\/g, '/')
            }))
            .filter((entry) => !!entry.rawPath);

        if (entries.length === 0) return;
        const folderName = entries[0].rawPath.split('/')[0] || '';
        const sourceSet = new Set<string>();

        for (const { rawPath } of entries) {
            const parts = rawPath.split('/').filter(Boolean);
            if (parts.length === 0) continue;
            const afterIndex = parts.findIndex((part) => part.toLowerCase() === 'after');
            if (afterIndex >= 0 && afterIndex < parts.length - 1) {
                sourceSet.add(parts.slice(afterIndex + 1).join('/'));
            }
        }

        // Fallback when folder does not contain "after" directory
        if (sourceSet.size === 0) {
            for (const { rawPath } of entries) {
                const parts = rawPath.split('/').filter(Boolean);
                const withoutTop = parts.slice(1);
                if (withoutTop.length > 0) sourceSet.add(withoutTop.join('/'));
            }
        }

        try {
            setIsUploadingConversation(true);

            const promptEntry = entries.find(({ rawPath }) => {
                const lower = rawPath.toLowerCase();
                return lower.endsWith('/01-user-prompt.txt') || lower === '01-user-prompt.txt';
            });
            const summaryEntry = entries.find(({ rawPath }) => {
                const lower = rawPath.toLowerCase();
                return lower.endsWith('/02-summary-and-notes.txt') || lower === '02-summary-and-notes.txt';
            });

            const [promptText, summaryText] = await Promise.all([
                promptEntry ? promptEntry.file.text() : Promise.resolve(''),
                summaryEntry ? summaryEntry.file.text() : Promise.resolve('')
            ]);

            await Promise.all(entries.map(({ file, rawPath }) =>
                api.uploadFile(file, 'conversations', {
                    storagePath: `conversations/${rawPath}`
                })
            ));

            setForm((prev) => ({
                ...prev,
                conversationFolder: folderName,
                sourceFiles: Array.from(sourceSet).filter(Boolean).sort(),
                prompt: promptText ? textToRichHtml(promptText) : prev.prompt,
                aiSummaryNotes: summaryText ? textToRichHtml(summaryText) : prev.aiSummaryNotes
            }));

            showNotification(t('rdproject.codeReview.uploadSuccess') || 'Conversation folder uploaded', 'success');
        } catch (error) {
            console.error('Failed to upload conversation folder', error);
            showNotification(t('rdproject.codeReview.uploadFailed') || 'Failed to upload conversation folder', 'error');
        } finally {
            setIsUploadingConversation(false);
            event.target.value = '';
        }
    };

    const handleSave = async () => {
        const selectedRequirementTitles = productRequirements
            .filter((req) => selectedRequirementIds.includes(String(req.id)))
            .map((req) => String(req.title || '').trim())
            .filter(Boolean);
        const normalizedRequirement = selectedRequirementTitles.join(' | ') || form.requirement.trim();

        if (!normalizedRequirement) {
            showNotification(t('rdproject.codeReview.validation.requirement') || 'Requirement is required', 'warning');
            return;
        }

        const payload: Partial<RDCodeReview> = {
            requirement: normalizedRequirement,
            requirementIds: selectedRequirementIds,
            coderId: form.coderId || undefined,
            prompt: form.prompt,
            aiSummaryNotes: form.aiSummaryNotes,
            sourceFiles: form.sourceFiles,
            reviewerId: form.reviewerId || undefined,
            status: form.status,
            evaluationResult: form.evaluationResult,
            conversationFolder: form.conversationFolder || undefined
        };

        try {
            setSaving(true);
            if (form.id) {
                const updated = await api.updateRDCodeReview(form.id, payload);
                setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
                setSelectedReview((prev) => (prev && prev.id === updated.id ? updated : prev));
                showNotification(t('common.updated') || 'Updated', 'success');
            } else {
                const created = await api.createRDCodeReview(payload);
                setItems((prev) => [created, ...prev]);
                showNotification(t('common.created') || 'Created', 'success');
            }
            setIsDrawerOpen(false);
        } catch (error) {
            console.error('Failed to save code review', error);
            showNotification(t('rdproject.message.saveFailed'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const applyUpdatedReview = (updated: RDCodeReview) => {
        setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setSelectedReview((prev) => (prev && prev.id === updated.id ? updated : prev));
    };

    const handleQuickApprove = async () => {
        if (!selectedReview) return;
        try {
            setIsQuickUpdating(true);
            const updated = await api.updateRDCodeReview(selectedReview.id, { status: 'pass' });
            applyUpdatedReview(updated);
            showNotification(t('rdproject.codeReview.quickApproveSuccess') || 'Review approved', 'success');
        } catch (error) {
            console.error('Failed to quick approve code review', error);
            showNotification(t('rdproject.codeReview.quickApproveFailed') || 'Failed to approve review', 'error');
        } finally {
            setIsQuickUpdating(false);
        }
    };

    const handleQuickReject = async () => {
        if (!selectedReview) return;
        const reason = rejectReason.trim();
        if (!reason) {
            showNotification(t('rdproject.codeReview.rejectReasonRequired') || 'Reject reason is required', 'warning');
            return;
        }
        try {
            setIsQuickUpdating(true);
            const reasonBlock = `<p><strong>${escapeHtml(t('rdproject.codeReview.rejectReasonLabel') || 'Reject Reason')}:</strong> ${escapeHtml(reason)}</p>`;
            const nextEvaluation = `${selectedReview.evaluationResult || ''}${selectedReview.evaluationResult ? '<hr/>' : ''}${reasonBlock}`;
            const updated = await api.updateRDCodeReview(selectedReview.id, {
                status: 'rejected',
                evaluationResult: nextEvaluation
            });
            applyUpdatedReview(updated);
            setIsRejectDialogOpen(false);
            setRejectReason('');
            showNotification(t('rdproject.codeReview.quickRejectSuccess') || 'Review rejected', 'success');
        } catch (error) {
            console.error('Failed to quick reject code review', error);
            showNotification(t('rdproject.codeReview.quickRejectFailed') || 'Failed to reject review', 'error');
        } finally {
            setIsQuickUpdating(false);
        }
    };

    const statusCounts = useMemo(() => ({
        pending: items.filter((i) => i.status === 'pending').length,
        pass: items.filter((i) => i.status === 'pass').length,
        rejected: items.filter((i) => i.status === 'rejected').length
    }), [items]);

    const selectedSourceFiles = useMemo(
        () => (Array.isArray(selectedReview?.sourceFiles) ? selectedReview?.sourceFiles : []),
        [selectedReview]
    );
    const fileTree = useMemo(() => createFileTree(selectedSourceFiles || []), [selectedSourceFiles]);
    const linkedRequirements = useMemo(() => {
        if (!selectedReview) return [];
        const ids = Array.isArray(selectedReview.requirementIds) ? selectedReview.requirementIds.map((id) => String(id)) : [];
        if (ids.length > 0) {
            return productRequirements.filter((req) => ids.includes(String(req.id)));
        }
        const titles = String(selectedReview.requirement || '')
            .split('|')
            .map((part) => part.trim())
            .filter(Boolean);
        return productRequirements.filter((req) => titles.includes(String(req.title || '').trim()));
    }, [selectedReview, productRequirements]);
    const diffRows = useMemo(
        () => buildDiffRows(selectedBeforeFileContent, selectedAfterFileContent),
        [selectedBeforeFileContent, selectedAfterFileContent]
    );
    const unifiedDiffRows = useMemo(() => buildUnifiedDiffRows(diffRows), [diffRows]);
    const selectedLanguage = useMemo(() => detectCodeLanguage(selectedFilePath), [selectedFilePath]);
    const modifiedRowIndexes = useMemo(
        () => unifiedDiffRows.reduce<number[]>((acc, row, index) => {
            if (row.kind !== 'context') acc.push(index);
            return acc;
        }, []),
        [unifiedDiffRows]
    );

    const jumpToDiffRow = (rowIndex: number) => {
        const container = diffScrollRef.current;
        if (!container) return;
        const target = container.querySelector(`[data-diff-row-index="${rowIndex}"]`) as HTMLElement | null;
        if (!target) return;
        const desiredTop = target.offsetTop - (container.clientHeight / 2) + (target.offsetHeight / 2);
        const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
        const targetTop = Math.max(0, Math.min(desiredTop, maxTop));
        container.scrollTo({ top: targetTop, behavior: 'smooth' });
    };

    useEffect(() => {
        const run = async () => {
            if (!selectedReview || !selectedFilePath) {
                setSelectedBeforeFileContent('');
                setSelectedAfterFileContent('');
                setSelectedFileError('');
                return;
            }
            const folder = String(selectedReview.conversationFolder || '').trim();
            if (!folder) {
                setSelectedBeforeFileContent('');
                setSelectedAfterFileContent('');
                setSelectedFileError(t('rdproject.codeReview.viewer.missingConversationFolder') || 'Missing conversation folder');
                return;
            }
            setSelectedFileLoading(true);
            setSelectedFileError('');
            try {
                const rawRelativePath = String(selectedFilePath || '').replace(/\\/g, '/');
                const normalizedRelativePath = normalizeRelativeStoragePath(rawRelativePath);
                const beforeKeys = Array.from(new Set([
                    `conversations/${folder}/before/${rawRelativePath}`,
                    `conversations/${folder}/before/${normalizedRelativePath}`
                ])).filter(Boolean);
                const afterKeys = Array.from(new Set([
                    `conversations/${folder}/after/${rawRelativePath}`,
                    `conversations/${folder}/after/${normalizedRelativePath}`
                ])).filter(Boolean);

                const fetchFirstOkText = async (keys: string[]) => {
                    for (const key of keys) {
                        const response = await fetch(
                            `/api/oss/proxy?key=${encodeURIComponent(key)}&stream=1`,
                            { method: 'GET' }
                        );
                        if (response.ok) return response.text();
                    }
                    return '';
                };

                const [beforeRaw, afterRaw] = await Promise.all([
                    fetchFirstOkText(beforeKeys),
                    fetchFirstOkText(afterKeys)
                ]);

                if (!afterRaw) {
                    throw new Error('After source file not found');
                }
                setSelectedBeforeFileContent(formatSourceForDisplay(selectedFilePath, beforeRaw));
                setSelectedAfterFileContent(formatSourceForDisplay(selectedFilePath, afterRaw));
            } catch (error) {
                console.error('Failed to load selected source file content', error);
                setSelectedBeforeFileContent('');
                setSelectedAfterFileContent('');
                setSelectedFileError(t('rdproject.codeReview.viewer.loadFailed') || 'Failed to load file content');
            } finally {
                setSelectedFileLoading(false);
            }
        };
        void run();
    }, [selectedReview, selectedFilePath, t]);

    const handleSearchClear = useCallback(() => {
        if (embedListInParentToolbar) onSearchClear?.();
        else setInternalSearch('');
    }, [embedListInParentToolbar, onSearchClear]);

    const loadReviewsRef = useRef(loadReviews);
    loadReviewsRef.current = loadReviews;
    const loadOptionsRef = useRef(loadOptions);
    loadOptionsRef.current = loadOptions;
    const openCreateRef = useRef(openCreate);
    openCreateRef.current = openCreate;

    useEffect(() => {
        if (!embedListInParentToolbar || !onToolbarApiChange) return;
        onToolbarApiChange({
            refresh: () => {
                void loadReviewsRef.current();
                void loadOptionsRef.current(true);
            },
            openNewReview: () => openCreateRef.current(),
            isOptionsLoading
        });
        return () => onToolbarApiChange(null);
    }, [embedListInParentToolbar, isOptionsLoading, onToolbarApiChange]);

    const codeReviewFilterBar = (
        <>
            <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 rounded-full text-xs border ${statusFilter === 'all' ? 'bg-gray-100 text-gray-800 border-gray-300' : 'bg-white text-gray-600 border-gray-200'}`}
            >
                {t('common.all') || 'All'} ({items.length})
            </button>
            <button
                type="button"
                onClick={() => setStatusFilter('pending')}
                className={`px-3 py-1.5 rounded-full text-xs border ${statusFilter === 'pending' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-white text-gray-600 border-gray-200'}`}
            >
                {statusMeta.pending.label} ({statusCounts.pending})
            </button>
            <button
                type="button"
                onClick={() => setStatusFilter('pass')}
                className={`px-3 py-1.5 rounded-full text-xs border ${statusFilter === 'pass' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-gray-600 border-gray-200'}`}
            >
                {statusMeta.pass.label} ({statusCounts.pass})
            </button>
            <button
                type="button"
                onClick={() => setStatusFilter('rejected')}
                className={`px-3 py-1.5 rounded-full text-xs border ${statusFilter === 'rejected' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-gray-600 border-gray-200'}`}
            >
                {statusMeta.rejected.label} ({statusCounts.rejected})
            </button>
        </>
    );

    const codeReviewListTable = (
        <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.requirement') || 'Requirement'}</th>
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.coder') || 'Coder'}</th>
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.prompt') || 'Prompt'}</th>
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.aiSummaryNotes') || 'AI Summary & Notes'}</th>
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.sourceFiles') || 'Source Files'}</th>
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.reviewer') || 'Reviewer'}</th>
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.status') || 'Status'}</th>
                        <th className="px-5 py-3 font-medium">{t('rdproject.codeReview.field.evaluationResult') || 'Evaluation Result'}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {filteredItems.map((item) => (
                        <tr key={item.id} className="hover:bg-indigo-50/30 transition-colors cursor-pointer" onClick={() => openDetail(item)}>
                            <td className="px-5 py-3">
                                <div className="font-medium text-gray-800">{item.requirement}</div>
                                {item.conversationFolder ? (
                                    <div className="text-xs text-gray-500 mt-1">{item.conversationFolder}</div>
                                ) : null}
                            </td>
                            <td className="px-5 py-3 text-sm text-gray-700">
                                {(() => {
                                    const meta = getMemberMeta(item.coderId, item.coderName);
                                    return (
                                        <UserNameAvatar
                                            name={meta.displayName}
                                            avatarUrl={meta.avatarUrl}
                                            avatarSize={24}
                                            className="min-w-0"
                                            textClassName="text-sm text-gray-700 truncate"
                                        />
                                    );
                                })()}
                            </td>
                            <td className="px-5 py-3 text-sm text-gray-600">{renderRichTextCell(item.prompt)}</td>
                            <td className="px-5 py-3 text-sm text-gray-600">{renderRichTextCell(item.aiSummaryNotes)}</td>
                            <td className="px-5 py-3 text-sm text-gray-700">{Array.isArray(item.sourceFiles) ? item.sourceFiles.length : 0}</td>
                            <td className="px-5 py-3 text-sm text-gray-700">
                                {(() => {
                                    const meta = getMemberMeta(item.reviewerId, item.reviewerName);
                                    return (
                                        <UserNameAvatar
                                            name={meta.displayName}
                                            avatarUrl={meta.avatarUrl}
                                            avatarSize={24}
                                            className="min-w-0"
                                            textClassName="text-sm text-gray-700 truncate"
                                        />
                                    );
                                })()}
                            </td>
                            <td className="px-5 py-3">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${statusMeta[item.status || 'pending'].className}`}>
                                    {statusMeta[item.status || 'pending'].label}
                                </span>
                            </td>
                            <td className="px-5 py-3 text-sm text-gray-600">{cleanPreview(item.evaluationResult)}</td>
                        </tr>
                    ))}
                    {!loading && filteredItems.length === 0 ? (
                        <tr>
                            <td colSpan={8} className="px-5 py-12 text-center text-gray-500">
                                {t('rdproject.codeReview.empty') || 'No code review records yet.'}
                            </td>
                        </tr>
                    ) : null}
                    {loading ? (
                        <tr>
                            <td colSpan={8} className="px-5 py-12 text-center text-gray-500">
                                {t('common.loading') || 'Loading...'}
                            </td>
                        </tr>
                    ) : null}
                </tbody>
            </table>
        </div>
    );

    return (
        <>
            {selectedReview ? (
                <div className="bg-white shadow-md overflow-hidden min-h-[600px] flex flex-col relative animate-fade-in [scrollbar-gutter:stable]">
                    <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-4">
                            <button
                                type="button"
                                onClick={closeDetail}
                                className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <div>
                                <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                                    {selectedReview.requirement}
                                    <span className="text-gray-400 font-normal">/ {t('rdproject.codeReview.title') || 'Code Review'}</span>
                                </h2>
                                <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-gray-500">
                                    <span className="font-medium text-gray-700">
                                        {(t('rdproject.codeReview.field.coder') || 'Coder')}: {selectedReview.coderName || '-'}
                                    </span>
                                    <span className="font-medium text-gray-700">
                                        {(t('rdproject.codeReview.field.reviewer') || 'Reviewer')}: {selectedReview.reviewerName || '-'}
                                    </span>
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${statusMeta[selectedReview.status || 'pending'].className}`}>
                                        {statusMeta[selectedReview.status || 'pending'].label}
                                    </span>
                                    {selectedReview.conversationFolder ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                                            <FolderOpen size={12} />
                                            {selectedReview.conversationFolder}
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            {selectedReview.status === 'pending' ? (
                                <>
                                    <button
                                        type="button"
                                        onClick={handleQuickApprove}
                                        disabled={isQuickUpdating}
                                        className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm font-medium disabled:opacity-60 disabled:cursor-not-allowed"
                                    >
                                        {t('rdproject.codeReview.quickApprove') || 'Approve'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setIsRejectDialogOpen(true)}
                                        disabled={isQuickUpdating}
                                        className="flex items-center gap-2 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors shadow-sm font-medium disabled:opacity-60 disabled:cursor-not-allowed"
                                    >
                                        {t('rdproject.codeReview.quickReject') || 'Reject'}
                                    </button>
                                </>
                            ) : null}
                            <button
                                type="button"
                                onClick={() => openEdit(selectedReview)}
                                className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                            >
                                <Pencil size={14} />
                                {t('common.edit') || 'Edit'}
                            </button>
                        </div>
                    </div>

                    <div className="border-b border-gray-200 bg-white px-5">
                        <div className="flex gap-6">
                            {[
                                { id: 'CONTENT', label: t('rdproject.codeReview.tab.content') || 'Content' },
                                { id: 'REQUIREMENTS', label: t('rdproject.codeReview.tab.requirements') || 'Requirements' },
                                { id: 'PROMPT', label: t('rdproject.codeReview.field.prompt') || 'Prompt' },
                                { id: 'SUMMARY', label: t('rdproject.codeReview.field.aiSummaryNotes') || 'AI Summary and Notes' },
                                { id: 'EVALUATION', label: t('rdproject.codeReview.field.evaluationResult') || 'Evaluation Result' }
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setDetailTab(tab.id as typeof detailTab)}
                                    className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${detailTab === tab.id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="p-5 flex-1 overflow-auto bg-gray-50/50">
                        {detailTab === 'CONTENT' ? (
                            <div className={`grid grid-cols-1 gap-4 ${isCatalogCollapsed ? 'lg:grid-cols-[56px_minmax(0,1fr)]' : 'lg:grid-cols-[320px_minmax(0,1fr)]'}`}>
                                <div className="bg-white border border-gray-200 rounded-xl p-4 h-fit">
                                    <button
                                        type="button"
                                        onClick={() => setIsCatalogCollapsed((prev) => !prev)}
                                        className="w-full text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2 hover:text-gray-700"
                                    >
                                        {isCatalogCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                                        <FolderOpen size={14} />
                                        <span>{(t('rdproject.codeReview.afterCatalog') || 'After Folder Catalog')}</span>
                                    </button>
                                    <div className={`space-y-1 max-h-[560px] overflow-auto pr-1 ${isCatalogCollapsed ? 'hidden' : ''}`}>
                                        {(() => {
                                            const renderNode = (node: FileTreeNode, prefix: string, depth: number): React.ReactNode[] => {
                                                const result: React.ReactNode[] = [];
                                                const dirNames = Object.keys(node.children).sort();
                                                for (const dirName of dirNames) {
                                                    const nextPrefix = prefix ? `${prefix}/${dirName}` : dirName;
                                                    result.push(
                                                        <div key={`dir-${nextPrefix}`} className="text-sm text-gray-700" style={{ paddingLeft: `${depth * 12}px` }}>
                                                            <div className="inline-flex items-center gap-1">
                                                                <FolderOpen size={13} className="text-amber-500" />
                                                                <span>{dirName}</span>
                                                            </div>
                                                        </div>
                                                    );
                                                    result.push(...renderNode(node.children[dirName], nextPrefix, depth + 1));
                                                }
                                                for (const fileName of [...node.files].sort()) {
                                                    const filePath = prefix ? `${prefix}/${fileName}` : fileName;
                                                    result.push(
                                                        <button
                                                            key={`file-${filePath}`}
                                                            type="button"
                                                            onClick={() => setSelectedFilePath(filePath)}
                                                            className={`w-full text-left text-sm rounded px-2 py-1.5 transition-colors ${selectedFilePath === filePath ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'text-gray-700 hover:bg-gray-100 border border-transparent'}`}
                                                            style={{ paddingLeft: `${depth * 12 + 8}px` }}
                                                        >
                                                            <span className="inline-flex items-center gap-1.5">
                                                                <FileText size={13} className="text-gray-400" />
                                                                <span className="truncate">{fileName}</span>
                                                            </span>
                                                        </button>
                                                    );
                                                }
                                                return result;
                                            };

                                            const content = renderNode(fileTree, '', 0);
                                            return content.length > 0 ? content : (
                                                <div className="text-sm text-gray-500">{t('rdproject.codeReview.emptyCatalog') || 'No source files'}</div>
                                            );
                                        })()}
                                    </div>
                                </div>
                                <div className="bg-white border border-gray-200 rounded-xl p-4">
                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center justify-between gap-2">
                                        <span>{(t('rdproject.codeReview.selectedFile') || 'Selected File')}</span>
                                        <span className="font-mono text-[11px] normal-case text-gray-500 truncate max-w-[70%]" title={selectedFilePath || '-'}>
                                            {selectedFilePath || '-'}
                                        </span>
                                    </div>
                                    {selectedFileLoading ? (
                                        <div className="h-[560px] border border-gray-200 rounded-lg bg-white flex items-center justify-center text-gray-500">
                                            <Loader2 size={16} className="animate-spin mr-2" />
                                            <span>{t('rdproject.codeReview.viewer.loading') || 'Loading source file...'}</span>
                                        </div>
                                    ) : selectedFileError ? (
                                        <div className="h-[560px] border border-red-200 rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm">
                                            {selectedFileError}
                                        </div>
                                    ) : (
                                        <div className="h-[560px] border border-gray-200 rounded-lg bg-white overflow-hidden flex">
                                            <div ref={diffScrollRef} className="flex-1 overflow-auto">
                                                <div
                                                    style={DIFF_VIEW_MONO_STYLE}
                                                    className={`sticky top-0 z-10 grid grid-cols-[4px_56px_56px_28px_minmax(0,1fr)] border-b border-gray-200 bg-gray-50 text-gray-600 ${DIFF_CODE_FONT}`}
                                                >
                                                    <div />
                                                    <div className="px-2 py-2 text-right text-[11px] font-semibold uppercase tracking-wide">Old</div>
                                                    <div className="px-2 py-2 text-right text-[11px] font-semibold uppercase tracking-wide">New</div>
                                                    <div className="px-2 py-2 text-center text-[11px] font-semibold uppercase tracking-wide"> </div>
                                                    <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide">Diff</div>
                                                </div>
                                                <div style={DIFF_VIEW_MONO_STYLE} className={`min-w-max ${DIFF_CODE_FONT}`}>
                                                    {unifiedDiffRows.length > 0 ? unifiedDiffRows.map((row, index) => {
                                                        const rowClass = row.kind === 'add'
                                                            ? 'bg-emerald-50'
                                                            : row.kind === 'remove'
                                                                ? 'bg-red-50'
                                                                : 'bg-white';
                                                        const markerClass = row.kind === 'add'
                                                            ? 'text-emerald-700'
                                                            : row.kind === 'remove'
                                                                ? 'text-red-700'
                                                                : 'text-gray-400';
                                                        const changeBarClass = row.kind === 'add'
                                                            ? 'bg-emerald-500'
                                                            : row.kind === 'remove'
                                                                ? 'bg-red-500'
                                                                : 'bg-transparent';
                                                        const displayLine = sanitizeDiffLineForDisplay(row.content.length > 0 ? row.content : ' ');
                                                        return (
                                                            <div
                                                                key={`diff-${index}`}
                                                                data-diff-row-index={index}
                                                                className={`grid grid-cols-[4px_56px_56px_28px_minmax(0,1fr)] items-stretch ${rowClass} ${DIFF_CODE_FONT}`}
                                                            >
                                                                <span className={`${changeBarClass}`} />
                                                                <span className="px-2 py-0.5 text-right text-gray-500 select-none tabular-nums">
                                                                    {row.leftLineNumber ?? ''}
                                                                </span>
                                                                <span className="px-2 py-0.5 text-right text-gray-500 select-none tabular-nums">
                                                                    {row.rightLineNumber ?? ''}
                                                                </span>
                                                                <span className={`px-2 py-0.5 text-center select-none font-semibold ${markerClass}`}>
                                                                    {row.marker}
                                                                </span>
                                                                <pre
                                                                    style={DIFF_VIEW_MONO_STYLE}
                                                                    className="m-0 border-0 bg-transparent px-3 py-0.5 whitespace-pre text-left justify-self-start min-w-0 [letter-spacing:0] [word-spacing:normal]"
                                                                >
                                                                    {tokenizeCodeLine(displayLine, selectedLanguage).map((token, tokenIndex) => (
                                                                        <span key={`tok-${index}-${tokenIndex}`} className={tokenClassName(token.type)}>
                                                                            {token.text}
                                                                        </span>
                                                                    ))}
                                                                </pre>
                                                            </div>
                                                        );
                                                    }) : (
                                                        <div className="px-3 py-2 text-sm text-gray-500 font-sans tracking-normal">
                                                            {t('rdproject.codeReview.viewer.empty') || 'No content'}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="w-5 border-l border-gray-200 bg-gray-50 relative shrink-0">
                                                {modifiedRowIndexes.map((rowIndex) => {
                                                    const row = unifiedDiffRows[rowIndex];
                                                    const topPercent = unifiedDiffRows.length <= 1
                                                        ? 0
                                                        : (rowIndex / (unifiedDiffRows.length - 1)) * 100;
                                                    const markerClass = row.kind === 'add'
                                                        ? 'bg-emerald-500 hover:bg-emerald-600'
                                                        : 'bg-red-500 hover:bg-red-600';
                                                    return (
                                                        <button
                                                            key={`gutter-${rowIndex}`}
                                                            type="button"
                                                            onClick={() => jumpToDiffRow(rowIndex)}
                                                            className={`absolute left-1 right-1 h-2 rounded-sm transition-colors ${markerClass}`}
                                                            style={{ top: `calc(${topPercent}% - 4px)` }}
                                                            title={`${row.kind === 'add' ? '+' : '-'} line ${row.kind === 'add' ? (row.rightLineNumber ?? '') : (row.leftLineNumber ?? '')}`}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : detailTab === 'REQUIREMENTS' ? (
                            <div className="bg-white border border-gray-200 rounded-xl p-0 overflow-hidden">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                                                <th className="px-5 py-3 font-medium">{t('requirement.table.title') || 'Title'}</th>
                                                <th className="px-5 py-3 font-medium">{t('requirement.table.manager') || 'Manager'}</th>
                                                <th className="px-5 py-3 font-medium">{t('requirement.table.priority') || 'Priority'}</th>
                                                <th className="px-5 py-3 font-medium">{t('requirement.table.status') || 'Status'}</th>
                                                <th className="px-5 py-3 font-medium">{t('requirement.table.productLine') || 'Product Lines'}</th>
                                                <th className="px-5 py-3 font-medium">{t('requirement.table.customer') || 'Customers'}</th>
                                                <th className="px-5 py-3 font-medium">{t('requirement.table.dueDate') || 'Due Date'}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {linkedRequirements.length > 0 ? linkedRequirements.map((req) => (
                                                <tr
                                                    key={req.id}
                                                    className="hover:bg-blue-50/20 cursor-pointer transition-colors"
                                                    onClick={() => openRequirementReadonly(String(req.id))}
                                                >
                                                    <td className="px-5 py-3 text-sm text-indigo-700 font-semibold underline decoration-dotted underline-offset-2">{req.title}</td>
                                                    <td className="px-5 py-3 text-sm text-gray-700">{req.productManagerName || '-'}</td>
                                                    <td className="px-5 py-3 text-sm text-gray-700">{req.priority || '-'}</td>
                                                    <td className="px-5 py-3 text-sm text-gray-700">{req.status || '-'}</td>
                                                    <td className="px-5 py-3 text-sm text-gray-700">
                                                        {Array.isArray(req.productLineNames) && req.productLineNames.length > 0 ? req.productLineNames.join(', ') : '-'}
                                                    </td>
                                                    <td className="px-5 py-3 text-sm text-gray-700">
                                                        {Array.isArray(req.customerNames) && req.customerNames.length > 0 ? req.customerNames.join(', ') : '-'}
                                                    </td>
                                                    <td className="px-5 py-3 text-sm text-gray-700">{req.expectedDeliveryDate || '-'}</td>
                                                </tr>
                                            )) : (
                                                <tr>
                                                    <td colSpan={7} className="px-5 py-10 text-center text-sm text-gray-500">
                                                        {t('rdproject.codeReview.requirements.empty') || 'No linked product requirements'}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-white border border-gray-200 rounded-xl p-5">
                                <div className="prose prose-sm max-w-none text-gray-800">
                                    {detailTab === 'PROMPT' ? (
                                        <div dangerouslySetInnerHTML={{ __html: selectedReview.prompt || '' }} />
                                    ) : detailTab === 'SUMMARY' ? (
                                        <div dangerouslySetInnerHTML={{ __html: selectedReview.aiSummaryNotes || '' }} />
                                    ) : (
                                        <div dangerouslySetInnerHTML={{ __html: selectedReview.evaluationResult || '' }} />
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            ) : embedListInParentToolbar ? (
                <div className="flex flex-col min-h-0 flex-1 bg-white">
                    <div className="px-5 py-3 border-b border-gray-200 flex flex-wrap items-center gap-2">
                        {codeReviewFilterBar}
                    </div>
                    {codeReviewListTable}
                </div>
            ) : (
                <StandardCardList
                    title={t('rdproject.codeReview.title') || 'Code Review'}
                    subtitle={t('rdproject.codeReview.subtitle') || 'Track AI-assisted code review records by conversation folder.'}
                    titleIcon={<ClipboardCheck className="text-indigo-600" size={22} />}
                    searchPlaceholder={t('rdproject.codeReview.search') || 'Search code reviews...'}
                    searchValue={search}
                    onSearchChange={setSearch}
                    onSearchClear={handleSearchClear}
                    headerActions={(
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => { void loadOptions(true); }}
                                disabled={isOptionsLoading}
                                className="flex items-center gap-2 px-3 py-2 bg-white text-gray-700 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                                title={hasLoadedOptions ? (t('common.refresh') || 'Refresh') : (t('common.loading') || 'Load')}
                            >
                                {isOptionsLoading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                {t('common.refresh') || 'Refresh'}
                            </button>
                            <button
                                type="button"
                                onClick={openCreate}
                                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                            >
                                <Plus size={16} />
                                {t('rdproject.codeReview.new') || 'New Review'}
                            </button>
                        </div>
                    )}
                    filterBar={codeReviewFilterBar}
                >
                    {codeReviewListTable}
                </StandardCardList>
            )}

            <StandardDrawer
                isOpen={isDrawerOpen}
                onClose={() => setIsDrawerOpen(false)}
                title={form.id ? (t('rdproject.codeReview.edit') || 'Edit Code Review') : (t('rdproject.codeReview.new') || 'New Review')}
                subtitle={t('rdproject.codeReview.subtitle') || 'Track AI-assisted code review records by conversation folder.'}
                widthClass="w-full max-w-4xl"
                headerIcon={<ClipboardCheck size={18} />}
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel') || 'Cancel',
                        variant: 'secondary',
                        onClick: () => setIsDrawerOpen(false)
                    },
                    {
                        id: 'save',
                        label: saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
                        variant: 'primary',
                        disabled: saving,
                        onClick: handleSave
                    }
                ]}
            >
                <div className="space-y-5">
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 mb-1">
                                    {t('rdproject.codeReview.field.requirement') || 'Requirement'}
                                </label>
                                <ProductRequirementMultiSelect
                                    requirements={productRequirements.map((req) => ({
                                        id: String(req.id),
                                        title: String(req.title || ''),
                                        priority: req.priority,
                                        status: req.status
                                    }))}
                                    selectedIds={selectedRequirementIds}
                                    onChange={(ids) => {
                                        setSelectedRequirementIds(ids);
                                        const selectedTitles = productRequirements
                                            .filter((req) => ids.includes(String(req.id)))
                                            .map((req) => String(req.title || '').trim())
                                            .filter(Boolean);
                                        setForm((prev) => ({
                                            ...prev,
                                            requirement: selectedTitles.join(' | ')
                                        }));
                                    }}
                                    label=""
                                    placeholder={t('rdproject.codeReview.requirementPlaceholder') || 'Select product requirement(s)...'}
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-gray-500 mb-1">
                                        {t('rdproject.codeReview.field.coder') || 'Coder'}
                                    </label>
                                    <MemberSingleSelect
                                        members={members}
                                        selectedId={form.coderId || null}
                                        onChange={(value) => setForm((prev) => ({ ...prev, coderId: value ? String(value) : '' }))}
                                        placeholder={t('rdproject.codeReview.placeholder.coder') || 'Select coder'}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-gray-500 mb-1">
                                        {t('rdproject.codeReview.field.reviewer') || 'Reviewer'}
                                    </label>
                                    <MemberSingleSelect
                                        members={members}
                                        selectedId={form.reviewerId || null}
                                        onChange={(value) => setForm((prev) => ({ ...prev, reviewerId: value ? String(value) : '' }))}
                                        placeholder={t('rdproject.codeReview.placeholder.reviewer') || 'Select reviewer'}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-500 mb-1">
                                    {t('rdproject.codeReview.field.prompt') || 'Prompt'}
                                </label>
                                <RichTextEditor
                                    value={form.prompt}
                                    onChange={(value) => setForm((prev) => ({ ...prev, prompt: value }))}
                                    placeholder={t('rdproject.codeReview.placeholder.prompt') || 'Paste coding prompt/context...'}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-500 mb-1">
                                    {t('rdproject.codeReview.field.aiSummaryNotes') || 'AI Summary & Notes'}
                                </label>
                                <RichTextEditor
                                    value={form.aiSummaryNotes}
                                    onChange={(value) => setForm((prev) => ({ ...prev, aiSummaryNotes: value }))}
                                    placeholder={t('rdproject.codeReview.placeholder.aiSummaryNotes') || 'Paste AI summary and notes...'}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-500 mb-1">
                                    {t('rdproject.codeReview.field.sourceFiles') || 'Source Files'}
                                </label>
                                <div className="flex flex-col md:flex-row md:items-center gap-3 mb-2">
                                    <label className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg cursor-pointer hover:bg-indigo-100">
                                        {isUploadingConversation ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                        {isUploadingConversation
                                            ? (t('rdproject.codeReview.uploading') || 'Uploading...')
                                            : (t('rdproject.codeReview.uploadConversationFolder') || 'Upload Conversation Folder')}
                                        <input
                                            type="file"
                                            multiple
                                            onChange={handleFolderUpload}
                                            disabled={isUploadingConversation}
                                            className="hidden"
                                            {...({ webkitdirectory: 'true', directory: '' } as any)}
                                        />
                                    </label>
                                    {form.conversationFolder ? (
                                        <span className="text-xs text-gray-500">{form.conversationFolder}</span>
                                    ) : null}
                                </div>
                                <textarea
                                    value={form.sourceFiles.join('\n')}
                                    onChange={(e) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            sourceFiles: e.target.value.split('\n').map((v) => v.trim()).filter(Boolean)
                                        }))
                                    }
                                    rows={6}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                                    placeholder={t('rdproject.codeReview.placeholder.sourceFiles') || 'Source files will be extracted from before/after folder paths...'}
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-gray-500 mb-1">
                                        {t('rdproject.codeReview.field.status') || 'Status'}
                                    </label>
                                    <select
                                        value={form.status}
                                        onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as FormState['status'] }))}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                                    >
                                        <option value="pending">{statusMeta.pending.label}</option>
                                        <option value="pass">{statusMeta.pass.label}</option>
                                        <option value="rejected">{statusMeta.rejected.label}</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-500 mb-1">
                                    {t('rdproject.codeReview.field.evaluationResult') || 'Evaluation Result'}
                                </label>
                                <RichTextEditor
                                    value={form.evaluationResult}
                                    onChange={(value) => setForm((prev) => ({ ...prev, evaluationResult: value }))}
                                    placeholder={t('rdproject.codeReview.placeholder.evaluationResult') || 'Write evaluation result...'}
                                />
                            </div>

                </div>
            </StandardDrawer>

            <ProductRequirementDrawer
                isOpen={isRequirementDrawerOpen}
                onClose={() => {
                    setIsRequirementDrawerOpen(false);
                    setViewingRequirementId(undefined);
                }}
                onSaved={() => { }}
                requirementId={viewingRequirementId}
                readOnly
            />

            {isRejectDialogOpen ? (
                <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/30 backdrop-blur-sm">
                    <div className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-gray-200 p-5">
                        <h3 className="text-lg font-semibold text-gray-800 mb-2">
                            {t('rdproject.codeReview.rejectDialog.title') || 'Reject Code Review'}
                        </h3>
                        <p className="text-sm text-gray-600 mb-3">
                            {t('rdproject.codeReview.rejectDialog.message') || 'Please provide the reject reason before confirming.'}
                        </p>
                        <textarea
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            rows={4}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-red-500 outline-none"
                            placeholder={t('rdproject.codeReview.rejectDialog.placeholder') || 'Enter reject reason...'}
                        />
                        <div className="mt-4 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsRejectDialogOpen(false);
                                    setRejectReason('');
                                }}
                                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                            >
                                {t('common.cancel') || 'Cancel'}
                            </button>
                            <button
                                type="button"
                                onClick={handleQuickReject}
                                disabled={isQuickUpdating}
                                className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-60"
                            >
                                {isQuickUpdating
                                    ? (t('rdproject.codeReview.rejectDialog.rejecting') || 'Rejecting...')
                                    : (t('rdproject.codeReview.quickReject') || 'Reject')}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </>
    );
};

export default RDCodeReviewTab;
