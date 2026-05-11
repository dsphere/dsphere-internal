import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';

jest.mock('../../../services/api');
jest.mock('../../../contexts/useLanguage');
jest.mock('../../../contexts/useNotification', () => ({
    useNotification: () => ({ showNotification: jest.fn() })
}));

jest.mock('react-router-dom', () => {
    const actual = jest.requireActual('react-router-dom') as any;
    return {
        ...actual,
        useNavigate: jest.fn(() => jest.fn()),
        useLocation: jest.fn(() => ({ pathname: '/product', search: '', hash: '', state: null, key: 'test' })),
        useSearchParams: jest.fn(() => [new URLSearchParams(), jest.fn()]),
    };
});

jest.mock('../Requirement/ProductRequirementDrawer', () => ({
    __esModule: true,
    default: () => <div data-testid="product-requirement-drawer" />,
}));
jest.mock('../Requirement/RequirementDetailPanel', () => ({
    __esModule: true,
    default: () => <div data-testid="requirement-detail-panel" />,
}));
jest.mock('../PRD/PRDDocumentDrawer', () => ({
    __esModule: true,
    default: () => <div data-testid="prd-document-drawer" />,
}));
jest.mock('../../uicontrols/RiskBadge', () => ({
    __esModule: true,
    default: () => <div data-testid="risk-badge" />,
}));
jest.mock('../../uicontrols/RichTextEditor', () => ({
    __esModule: true,
    default: ({ value, onChange }: any) => (
        <textarea data-testid="rich-text-editor" value={value || ''} onChange={e => onChange?.(e.target.value)} />
    ),
}));

jest.mock('lucide-react', () => ({
    Plus: () => <span data-testid="icon-plus" />,
    ClipboardList: () => <span data-testid="icon-clipboard-list" />,
    Calendar: () => <span data-testid="icon-calendar" />,
    FileText: () => <span data-testid="icon-file-text" />,
    Sparkles: () => <span data-testid="icon-sparkles" />,
    Filter: () => <span data-testid="icon-filter" />,
    CheckCircle2: () => <span data-testid="icon-check-circle" />,
    ArrowUpDown: () => <span data-testid="icon-arrow-up-down" />,
    ArrowDown: () => <span data-testid="icon-arrow-down" />,
    ArrowUp: () => <span data-testid="icon-arrow-up" />,
    ArrowLeft: () => <span data-testid="icon-arrow-left" />,
    Pencil: () => <span data-testid="icon-pencil" />,
    X: () => <span data-testid="icon-x" />,
    ChevronDown: () => <span data-testid="icon-chevron-down" />,
    ChevronLeft: () => <span data-testid="icon-chevron-left" />,
    ChevronRight: () => <span data-testid="icon-chevron-right" />,
    EyeOff: () => <span data-testid="icon-eye-off" />,
    MoreVertical: () => <span data-testid="icon-more-vertical" />,
    Loader2: () => <span data-testid="icon-loader" />,
    Link2: () => <span data-testid="icon-link2" />,
    Unlink2: () => <span data-testid="icon-unlink2" />,
    FolderKanban: () => <span data-testid="icon-folder-kanban" />,
    AlignLeft: () => <span data-testid="icon-align-left" />,
    Rocket: () => <span data-testid="icon-rocket" />,
    Layers: () => <span data-testid="icon-layers" />,
    Columns2: () => <span data-testid="icon-columns2" />,
    GripVertical: () => <span data-testid="icon-grip-vertical" />,
    RotateCcw: () => <span data-testid="icon-rotate-ccw" />,
    Search: () => <span data-testid="icon-search" />,
}));

import ProductRequirementsList from './ProductRequirementsList';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const mockRequirements = [
    {
        id: 'req-1',
        title: 'Login Authentication',
        description: '<p>Implement login flow</p>',
        priority: 'High',
        status: 'In Progress',
        source: 'Internal',
        expectedDeliveryDate: '2026-06-01',
        createdAt: '2026-01-15T08:00:00Z',
        createdBy: 'user-1',
        createdByName: 'Alice',
        productManagerId: 'pm-1',
        productManagerName: 'Bob',
        productManagerAvatarUrl: null,
        projectId: 'proj-1',
        projectName: 'Project Alpha',
        customerIds: ['cust-1'],
        productLineIds: ['pl-1'],
        featureNames: ['Auth', 'SSO'],
        linkWarnings: [],
    },
    {
        id: 'req-2',
        title: 'Dashboard Charts',
        description: '<p>Build dashboard</p>',
        priority: 'Medium',
        status: 'Pending',
        source: 'Sales Project',
        expectedDeliveryDate: '2026-07-01',
        createdAt: '2026-02-10T08:00:00Z',
        createdBy: 'user-2',
        createdByName: 'Charlie',
        productManagerId: 'pm-2',
        productManagerName: 'Diana',
        productManagerAvatarUrl: null,
        projectId: 'proj-2',
        projectName: 'Project Beta',
        customerIds: ['cust-2'],
        productLineIds: ['pl-2'],
        featureNames: ['Charts'],
        linkWarnings: [],
    },
    {
        id: 'req-3',
        title: 'Export Feature',
        description: null,
        priority: 'Low',
        status: 'Completed',
        source: 'Customer Request',
        expectedDeliveryDate: null,
        createdAt: '2026-03-01T08:00:00Z',
        createdBy: 'user-1',
        createdByName: 'Alice',
        productManagerId: null,
        productManagerName: null,
        productManagerAvatarUrl: null,
        projectId: 'proj-1',
        projectName: 'Project Alpha',
        customerIds: [],
        productLineIds: ['pl-1'],
        featureNames: [],
        linkWarnings: ['missing_customer_link'],
    },
];

const mockProductLines = [
    { id: 'pl-1', name: 'Core Platform', logo_url: null },
    { id: 'pl-2', name: 'Analytics Suite', logo_url: null },
];

const mockCustomerDirectory = [
    { id: 'cust-1', shortName: 'Acme', companyName: 'Acme Corp', logoUrl: null },
    { id: 'cust-2', shortName: 'Globex', companyName: 'Globex Inc', logoUrl: null },
];

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STORAGE_VISIBLE_KEY = 'productRequirementsList_visibleColumns';
const STORAGE_ORDER_KEY = 'productRequirementsList_columnOrder';

// The component wraps rawT with a fallback: it extracts the last segment
// of the key and adds spaces before uppercase letters.
// So 'requirement.table.chooseColumns' → 'choose Columns'
// We use these transformed values in assertions.

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function setupMocks(overrides?: {
    requirements?: any[];
    searchParams?: URLSearchParams;
}) {
    const {
        requirements = mockRequirements,
        searchParams = new URLSearchParams(),
    } = overrides ?? {};

    const mockSetSearchParams = jest.fn();

    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useSearchParams as jest.Mock).mockReturnValue([searchParams, mockSetSearchParams]);
    (useNavigate as jest.Mock).mockReturnValue(jest.fn());
    (useLocation as jest.Mock).mockReturnValue({ pathname: '/product', search: '', hash: '', state: null, key: 'test' });
    (api.getProductRequirements as jest.Mock).mockImplementation(async (filters: Record<string, unknown> | undefined) => {
        let rows = requirements;
        const st = filters?.statuses != null ? String(filters.statuses) : '';
        if (st) {
            const allowed = new Set(st.split(',').map((s) => s.trim()).filter(Boolean));
            rows = rows.filter((r: any) => allowed.has(r.status));
        }
        const page = Math.max(1, Number(filters?.page) || 1);
        const limit = Math.max(1, Number(filters?.limit) || 20);
        const total = rows.length;
        const start = (page - 1) * limit;
        const data = rows.slice(start, start + limit);
        return {
            data,
            pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        };
    });
    (api.getProductLinesDirectory as jest.Mock).mockResolvedValue(mockProductLines);
    (api.getPRDDocumentsPage as jest.Mock).mockResolvedValue({
        data: [],
        pagination: { total: 0, page: 1, limit: 10 },
    });
    (api.getCustomerDirectory as jest.Mock).mockResolvedValue(mockCustomerDirectory);

    return { mockSetSearchParams };
}

async function renderAndWaitForData() {
    render(<ProductRequirementsList />);
    await waitFor(() => {
        expect(screen.getByText('Login Authentication')).toBeInTheDocument();
    });
}

function openColumnsDropdown() {
    // The button title goes through the component's t() fallback:
    // 'requirement.table.chooseColumns' → 'choose Columns'
    const columnsBtn = screen.getByTitle('choose Columns');
    fireEvent.click(columnsBtn);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ProductRequirementsList', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        localStorage.clear();
    });

    // -----------------------------------------------------------------------
    // Rendering & data loading
    // -----------------------------------------------------------------------

    describe('rendering and data loading', () => {
        it('renders table with all requirements when status filter is ALL', async () => {
            setupMocks({ searchParams: new URLSearchParams('reqStatus=ALL') });
            await renderAndWaitForData();

            expect(screen.getByText('Login Authentication')).toBeInTheDocument();
            expect(screen.getByText('Dashboard Charts')).toBeInTheDocument();
            expect(screen.getByText('Export Feature')).toBeInTheDocument();
        });

        it('calls APIs on mount', async () => {
            setupMocks();
            await renderAndWaitForData();

            expect(api.getProductRequirements).toHaveBeenCalledTimes(1);
            expect(api.getProductLinesDirectory).toHaveBeenCalledTimes(1);
            expect(api.getPRDDocumentsPage).toHaveBeenCalledTimes(1);
        });

        it('renders empty state when no requirements', async () => {
            setupMocks({ requirements: [] });
            render(<ProductRequirementsList />);

            await waitFor(() => {
                // 'requirement.noRequirements' → 'no Requirements'
                expect(screen.getByText('no Requirements')).toBeInTheDocument();
            });
        });

        it('renders creator names', async () => {
            setupMocks();
            await renderAndWaitForData();

            const aliceElements = screen.getAllByText('Alice');
            expect(aliceElements.length).toBeGreaterThanOrEqual(1);
            expect(screen.getByText('Charlie')).toBeInTheDocument();
        });

        it('renders manager names', async () => {
            setupMocks();
            await renderAndWaitForData();

            expect(screen.getByText('Bob')).toBeInTheDocument();
            expect(screen.getByText('Diana')).toBeInTheDocument();
        });

        it('renders feature names', async () => {
            setupMocks();
            await renderAndWaitForData();

            expect(screen.getByText('Auth, SSO')).toBeInTheDocument();
            expect(screen.getByText('Charts')).toBeInTheDocument();
        });
    });

    // -----------------------------------------------------------------------
    // Table structure & frozen columns
    // -----------------------------------------------------------------------

    describe('table structure', () => {
        it('uses table-auto layout', async () => {
            setupMocks();
            await renderAndWaitForData();

            const table = document.querySelector('table');
            expect(table).toBeTruthy();
            expect(table?.className).toContain('table-auto');
            expect(table?.className).not.toContain('table-fixed');
        });

        it('renders all 13 column headers by default', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            expect(thElements.length).toBe(13);
        });

        it('title column has sticky left-0', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            expect(thElements[0]?.className).toContain('sticky');
            expect(thElements[0]?.className).toContain('left-0');
        });

        it('status column has sticky right-0', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = Array.from(document.querySelectorAll('thead th'));
            const statusTh = thElements.find(th => th.className.includes('right-0'));
            expect(statusTh).toBeTruthy();
            expect(statusTh?.className).toContain('sticky');
        });

        it('applies minWidth style from column config', async () => {
            setupMocks();
            await renderAndWaitForData();

            const firstTh = document.querySelector('thead th') as HTMLElement | null;
            expect(firstTh?.style.minWidth).toBe('180px');
        });

        it('renders fewer columns when some are hidden', async () => {
            localStorage.setItem(STORAGE_VISIBLE_KEY, JSON.stringify({
                title: true, description: true, branch: true, prdStatus: true,
                createdBy: false, sourceAndRisk: false, manager: true, priority: false,
                status: true, productLine: false, customer: false,
                involvedFeatures: false, expectedDeliveryDate: false,
            }));

            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            expect(thElements.length).toBe(6);
        });

        it('sticky td cells have group-hover class for hover sync', async () => {
            setupMocks();
            await renderAndWaitForData();

            const dataRow = Array.from(document.querySelectorAll('tbody tr'))
                .find(tr => tr.className.includes('group'));
            expect(dataRow).toBeTruthy();

            if (dataRow) {
                const stickyTds = dataRow.querySelectorAll('td.sticky');
                stickyTds.forEach(td => {
                    expect(td.className).toContain('group-hover:bg-[#fafbff]');
                });
            }
        });
    });

    // -----------------------------------------------------------------------
    // Column visibility dropdown
    // -----------------------------------------------------------------------

    describe('column visibility dropdown', () => {
        it('opens dropdown when button is clicked', async () => {
            setupMocks();
            await renderAndWaitForData();

            openColumnsDropdown();

            // 'requirement.table.selectAll' → 'select All'
            expect(screen.getByText('select All')).toBeInTheDocument();
        });

        it('shows drag handles for all 13 columns', async () => {
            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const gripIcons = screen.getAllByTestId('icon-grip-vertical');
            expect(gripIcons.length).toBe(13);
        });

        it('shows reset button at bottom of columns dropdown', async () => {
            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const resetBtn = document.querySelector('.columns-dropdown [data-testid="icon-rotate-ccw"]')?.closest('button');
            expect(resetBtn).toBeTruthy();
        });

        it('title column checkbox is disabled', async () => {
            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            // 'requirement.form.title' → 'title'
            const titleLabel = screen.getAllByText('title').find(el =>
                el.closest('[draggable="true"]')
            );
            expect(titleLabel).toBeTruthy();
            const titleCheckbox = titleLabel?.closest('label')?.querySelector('input[type="checkbox"]');
            expect(titleCheckbox).toBeDisabled();
            expect(titleCheckbox).toBeChecked();
        });

        it('hides column when unchecked and persists to localStorage', async () => {
            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            // 'requirement.form.description' → 'description'
            const descLabel = screen.getAllByText('description').find(el =>
                el.closest('[draggable="true"]')
            );
            expect(descLabel).toBeTruthy();
            const descCheckbox = descLabel?.closest('label')?.querySelector('input[type="checkbox"]');

            expect(descCheckbox).toBeTruthy();
            if (descCheckbox) fireEvent.click(descCheckbox);

            const stored = JSON.parse(localStorage.getItem(STORAGE_VISIBLE_KEY) || '{}');
            expect(stored.description).toBe(false);
            expect(stored.title).toBe(true);
        });

        it('restores visibility from localStorage', async () => {
            localStorage.setItem(STORAGE_VISIBLE_KEY, JSON.stringify({
                title: true, description: false, branch: true, prdStatus: true,
                createdBy: false, sourceAndRisk: true, manager: true, priority: true,
                status: true, productLine: true, customer: true,
                involvedFeatures: true, expectedDeliveryDate: true,
            }));

            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const descLabel = screen.getAllByText('description').find(el =>
                el.closest('[draggable="true"]')
            );
            const descCheckbox = descLabel?.closest('label')?.querySelector('input[type="checkbox"]');
            expect(descCheckbox).not.toBeChecked();
        });
    });

    // -----------------------------------------------------------------------
    // Select All
    // -----------------------------------------------------------------------

    describe('select all toggle', () => {
        it('unchecks all except title when "Select All" is unchecked', async () => {
            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const selectAllLabel = screen.getByText('select All');
            const selectAllCheckbox = selectAllLabel.closest('label')?.querySelector('input[type="checkbox"]');
            expect(selectAllCheckbox).toBeTruthy();

            if (selectAllCheckbox) fireEvent.click(selectAllCheckbox);

            const stored = JSON.parse(localStorage.getItem(STORAGE_VISIBLE_KEY) || '{}');
            expect(stored.title).toBe(true);
            expect(stored.description).toBe(false);
            expect(stored.status).toBe(false);
        });

        it('checks all when "Select All" is checked from partially-hidden state', async () => {
            localStorage.setItem(STORAGE_VISIBLE_KEY, JSON.stringify({
                title: true, description: false, branch: false, prdStatus: false,
                createdBy: false, sourceAndRisk: false, manager: false, priority: false,
                status: false, productLine: false, customer: false,
                involvedFeatures: false, expectedDeliveryDate: false,
            }));

            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const selectAllLabel = screen.getByText('select All');
            const selectAllCheckbox = selectAllLabel.closest('label')?.querySelector('input[type="checkbox"]');
            if (selectAllCheckbox) fireEvent.click(selectAllCheckbox);

            const stored = JSON.parse(localStorage.getItem(STORAGE_VISIBLE_KEY) || '{}');
            expect(stored.title).toBe(true);
            expect(stored.description).toBe(true);
            expect(stored.status).toBe(true);
            expect(stored.expectedDeliveryDate).toBe(true);
        });
    });

    // -----------------------------------------------------------------------
    // Column order & drag
    // -----------------------------------------------------------------------

    describe('column order', () => {
        it('defaults to standard order when no localStorage', async () => {
            setupMocks();
            await renderAndWaitForData();
            expect(localStorage.getItem(STORAGE_ORDER_KEY)).toBeNull();
        });

        it('restores column order from localStorage', async () => {
            const customOrder = [
                'status', 'title', 'priority', 'description', 'branch', 'prdStatus', 'createdBy',
                'sourceAndRisk', 'manager', 'productLine', 'customer',
                'involvedFeatures', 'expectedDeliveryDate',
            ];
            localStorage.setItem(STORAGE_ORDER_KEY, JSON.stringify(customOrder));

            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            // First column should be status (has sticky right-0)
            expect(thElements[0]?.className).toContain('right-0');
        });

        it('has draggable items in column dropdown', async () => {
            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const gripIcons = screen.getAllByTestId('icon-grip-vertical');
            const draggableItems = gripIcons.map(icon => icon.closest('[draggable="true"]'));
            draggableItems.forEach(item => expect(item).toBeTruthy());
        });

        it('persists new order after drag-and-drop', async () => {
            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const gripIcons = screen.getAllByTestId('icon-grip-vertical');
            const draggableItems = gripIcons.map(icon => icon.closest('[draggable="true"]'));

            if (draggableItems[0] && draggableItems[1]) {
                fireEvent.dragStart(draggableItems[0]);
                fireEvent.dragOver(draggableItems[1]);
                fireEvent.drop(draggableItems[1]);
                fireEvent.dragEnd(draggableItems[0]);
            }

            const storedOrder = JSON.parse(localStorage.getItem(STORAGE_ORDER_KEY) || '[]');
            expect(storedOrder.length).toBe(13);
            expect(storedOrder[0]).toBe('description');
            expect(storedOrder[1]).toBe('title');
        });
    });

    // -----------------------------------------------------------------------
    // Reset
    // -----------------------------------------------------------------------

    describe('reset column settings', () => {
        it('resets visibility and order to defaults', async () => {
            localStorage.setItem(STORAGE_VISIBLE_KEY, JSON.stringify({
                title: true, description: false, branch: true, prdStatus: true,
                createdBy: false, sourceAndRisk: true, manager: true, priority: true,
                status: true, productLine: true, customer: true,
                involvedFeatures: true, expectedDeliveryDate: true,
            }));
            localStorage.setItem(STORAGE_ORDER_KEY, JSON.stringify([
                'status', 'title', 'priority', 'description', 'branch', 'prdStatus', 'createdBy',
                'sourceAndRisk', 'manager', 'productLine', 'customer',
                'involvedFeatures', 'expectedDeliveryDate',
            ]));

            setupMocks();
            await renderAndWaitForData();
            openColumnsDropdown();

            const resetBtn = document.querySelector('.columns-dropdown [data-testid="icon-rotate-ccw"]')?.closest('button');
            expect(resetBtn).toBeTruthy();
            fireEvent.click(resetBtn!);

            const storedVisible = JSON.parse(localStorage.getItem(STORAGE_VISIBLE_KEY) || '{}');
            expect(storedVisible.description).toBe(true);
            expect(storedVisible.createdBy).toBe(true);

            const storedOrder = JSON.parse(localStorage.getItem(STORAGE_ORDER_KEY) || '[]');
            expect(storedOrder[0]).toBe('title');
            expect(storedOrder[1]).toBe('description');
        });
    });

    // -----------------------------------------------------------------------
    // Filter controls
    // -----------------------------------------------------------------------

    describe('filter controls', () => {
        it('renders filter buttons in column headers', async () => {
            setupMocks();
            await renderAndWaitForData();

            // 'common.filter' → 'filter'
            const filterButtons = screen.getAllByTitle('filter');
            expect(filterButtons.length).toBeGreaterThanOrEqual(1);
        });
    });

    // -----------------------------------------------------------------------
    // Column header hover actions (move left / move right / hide)
    // -----------------------------------------------------------------------

    describe('column header hover actions (popover)', () => {
        function openColumnMenu(thElement: Element) {
            fireEvent.mouseEnter(thElement);
            const trigger = thElement.querySelector('[data-testid="icon-more-vertical"]')?.closest('button');
            expect(trigger).toBeTruthy();
            if (trigger) fireEvent.click(trigger);
        }

        it('shows trigger icon visible on hover and hides on mouse leave', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            const descTh = thElements[1];

            const triggerBtn = descTh.querySelector('[data-testid="icon-more-vertical"]')?.closest('button');
            expect(triggerBtn).toBeTruthy();
            expect(triggerBtn!.className).toContain('opacity-0');

            fireEvent.mouseEnter(descTh);
            expect(triggerBtn!.className).toContain('opacity-100');

            fireEvent.mouseLeave(descTh);
            expect(triggerBtn!.className).toContain('opacity-0');
        });

        it('does not render trigger for title column', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            const titleTh = thElements[0];

            expect(titleTh.querySelector('[data-testid="icon-more-vertical"]')).toBeNull();
        });

        it('opens popover menu on trigger click', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            openColumnMenu(thElements[1]);

            expect(screen.queryAllByTestId('icon-eye-off').length).toBeGreaterThan(0);
            expect(screen.queryAllByTestId('icon-chevron-left').length).toBeGreaterThanOrEqual(0);
        });

        it('moves column left when clicking left-move in menu', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            openColumnMenu(thElements[4]); // createdBy at index 4 (after title, description, branch, prdStatus)

            const menuItems = thElements[4].querySelectorAll('.col-action-menu button');
            const moveLeftBtn = Array.from(menuItems).find(btn =>
                btn.querySelector('[data-testid="icon-chevron-left"]')
            );
            expect(moveLeftBtn).toBeTruthy();
            if (moveLeftBtn) fireEvent.click(moveLeftBtn);

            const storedOrder = JSON.parse(localStorage.getItem(STORAGE_ORDER_KEY) || '[]');
            // Move left swaps with immediate predecessor (prdStatus), not all the way past description.
            expect(storedOrder.indexOf('createdBy')).toBeLessThan(storedOrder.indexOf('prdStatus'));
        });

        it('moves column right when clicking right-move in menu', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            openColumnMenu(thElements[1]); // description at index 1

            const menuItems = thElements[1].querySelectorAll('.col-action-menu button');
            const moveRightBtn = Array.from(menuItems).find(btn =>
                btn.querySelector('[data-testid="icon-chevron-right"]')
            );
            expect(moveRightBtn).toBeTruthy();
            if (moveRightBtn) fireEvent.click(moveRightBtn);

            const storedOrder = JSON.parse(localStorage.getItem(STORAGE_ORDER_KEY) || '[]');
            // Move right swaps with immediate successor (branch).
            expect(storedOrder.indexOf('description')).toBeGreaterThan(storedOrder.indexOf('branch'));
        });

        it('hides column via menu and syncs with columns dropdown', async () => {
            setupMocks();
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            openColumnMenu(thElements[1]); // description

            const menuItems = thElements[1].querySelectorAll('.col-action-menu button');
            const hideBtn = Array.from(menuItems).find(btn =>
                btn.querySelector('[data-testid="icon-eye-off"]')
            );
            expect(hideBtn).toBeTruthy();
            if (hideBtn) fireEvent.click(hideBtn);

            const storedVisible = JSON.parse(localStorage.getItem(STORAGE_VISIBLE_KEY) || '{}');
            expect(storedVisible.description).toBe(false);

            const newThElements = document.querySelectorAll('thead th');
            expect(newThElements.length).toBe(12);
        });
    });

    // -----------------------------------------------------------------------
    // Grouping: createdBy & involvedFeatures
    // -----------------------------------------------------------------------

    describe('grouping extensions', () => {
        it('groups by createdBy when reqGroupBy=createdBy', async () => {
            setupMocks({ searchParams: new URLSearchParams('reqGroupBy=createdBy') });
            await renderAndWaitForData();

            const groupRows = Array.from(document.querySelectorAll('tbody tr'))
                .filter(tr => tr.className.includes('bg-gray-100'));
            expect(groupRows.length).toBeGreaterThanOrEqual(1);

            const labels = groupRows.map(tr => tr.textContent);
            expect(labels.some(l => l?.includes('Alice'))).toBe(true);
        });

        it('groups by involvedFeatures when reqGroupBy=involvedFeatures', async () => {
            setupMocks({ searchParams: new URLSearchParams('reqGroupBy=involvedFeatures') });
            await renderAndWaitForData();

            const groupRows = Array.from(document.querySelectorAll('tbody tr'))
                .filter(tr => tr.className.includes('bg-gray-100'));
            expect(groupRows.length).toBeGreaterThanOrEqual(1);

            const labels = groupRows.map(tr => tr.textContent);
            expect(labels.some(l => l?.includes('Auth'))).toBe(true);
        });

        it('shows group option in column action menu for groupable columns', async () => {
            setupMocks({ searchParams: new URLSearchParams('reqStatus=ALL') });
            await renderAndWaitForData();

            const thElements = document.querySelectorAll('thead th');
            const managerTh = Array.from(thElements).find(th => th.textContent?.includes('manager'));
            expect(managerTh).toBeTruthy();

            fireEvent.mouseEnter(managerTh!);
            const trigger = managerTh!.querySelector('.col-action-menu');
            expect(trigger).toBeTruthy();
            fireEvent.click(trigger!);

            const layersIcons = screen.getAllByTestId('icon-layers');
            expect(layersIcons.length).toBeGreaterThanOrEqual(1);
        });
    });

    // -----------------------------------------------------------------------
    // Group collapse / expand
    // -----------------------------------------------------------------------

    describe('group collapse', () => {
        it('collapses group when clicking header and expands on second click', async () => {
            setupMocks({ searchParams: new URLSearchParams('reqGroupBy=priority') });
            await renderAndWaitForData();

            const groupRows = Array.from(document.querySelectorAll('tbody tr'))
                .filter(tr => tr.className.includes('bg-gray-100'));
            expect(groupRows.length).toBeGreaterThanOrEqual(1);

            const totalRowsBefore = document.querySelectorAll('tbody tr').length;

            fireEvent.click(groupRows[0]);

            const totalRowsAfter = document.querySelectorAll('tbody tr').length;
            expect(totalRowsAfter).toBeLessThan(totalRowsBefore);

            fireEvent.click(groupRows[0]);

            const totalRowsRestored = document.querySelectorAll('tbody tr').length;
            expect(totalRowsRestored).toBe(totalRowsBefore);
        });

        it('shows chevron-down icon for expanded group', async () => {
            setupMocks({ searchParams: new URLSearchParams('reqGroupBy=status') });
            await renderAndWaitForData();

            const chevronDownIcons = screen.getAllByTestId('icon-chevron-down');
            expect(chevronDownIcons.length).toBeGreaterThanOrEqual(1);
        });
    });

    // -----------------------------------------------------------------------
    // Default OPEN status filter
    // -----------------------------------------------------------------------

    describe('default OPEN status filter', () => {
        it('shows only Pending and In Progress by default (no reqStatus param)', async () => {
            setupMocks();
            await renderAndWaitForData();

            expect(screen.getByText('Login Authentication')).toBeInTheDocument();
            expect(screen.getByText('Dashboard Charts')).toBeInTheDocument();
            expect(screen.queryByText('Export Feature')).not.toBeInTheDocument();
        });

        it('shows all when reqStatus=ALL is explicit', async () => {
            setupMocks({ searchParams: new URLSearchParams('reqStatus=ALL') });
            await renderAndWaitForData();

            expect(screen.getByText('Login Authentication')).toBeInTheDocument();
            expect(screen.getByText('Dashboard Charts')).toBeInTheDocument();
            expect(screen.getByText('Export Feature')).toBeInTheDocument();
        });

        it('sends default OPEN statuses to paginated API', async () => {
            setupMocks();
            await renderAndWaitForData();

            expect(api.getProductRequirements).toHaveBeenCalledWith(
                expect.objectContaining({
                    statuses: 'Pending,In Progress',
                    page: 1,
                    limit: 20,
                })
            );
        });
    });
});
