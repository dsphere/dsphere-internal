import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import type { Customer, RDProject, RDTask, SalesMember } from '../../../types';
import { api } from '../../../services/api';
import type { RDTaskImportPreviewRow, ParsedImportRow } from './types';
import { directoryMemberToSalesMemberStub } from './rdTaskPageMemberStubs';

export function useRDTaskPageImport(args: {
    project?: RDProject | null;
    members: SalesMember[];
    customers: Customer[];
    showError: (message: string) => void;
    showSuccess: (message: string) => void;
    loadTasks: () => Promise<void>;
}) {
    const { project, members, customers, showError, showSuccess, loadTasks } = args;

    const [isImporting, setIsImporting] = useState(false);
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);
    const [isParsingImport, setIsParsingImport] = useState(false);
    const [importFileName, setImportFileName] = useState('');
    const [importSkippedRows, setImportSkippedRows] = useState(0);
    const [importPreviewRows, setImportPreviewRows] = useState<RDTaskImportPreviewRow[]>([]);
    const [blockUnresolvedRows, setBlockUnresolvedRows] = useState(false);
    const [importProjectId, setImportProjectId] = useState<string>(project?.id || '');
    const importInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setImportProjectId(project?.id || '');
    }, [project?.id]);

    const toNormalized = (value: unknown) => String(value || '').trim().toLowerCase();

    const resetImportState = useCallback(() => {
        setImportFileName('');
        setImportSkippedRows(0);
        setImportPreviewRows([]);
        if (importInputRef.current) importInputRef.current.value = '';
    }, []);

    const handleCloseImportModal = useCallback(() => {
        if (isImporting || isParsingImport) return;
        setIsImportModalOpen(false);
        resetImportState();
    }, [isImporting, isParsingImport, resetImportState]);

    const unresolvedPreviewRows = useMemo(
        () => importPreviewRows.filter((row) => row.unresolvedCreator || row.unresolvedAssignee || row.unresolvedCustomers.length > 0),
        [importPreviewRows]
    );
    const importBlockedByStrictMode = blockUnresolvedRows && unresolvedPreviewRows.length > 0;

    const resolveCustomersWithActiveAI = useCallback(async (
        unresolvedNames: string[],
        availableCustomers: Customer[]
    ): Promise<Map<string, string>> => {
        const result = new Map<string, string>();
        if (unresolvedNames.length === 0 || availableCustomers.length === 0) return result;

        try {
            const compactCustomers = availableCustomers.map((c) => ({
                id: String(c.id),
                companyName: c.companyName || '',
                shortName: c.shortName || ''
            }));

            const messages = [
                {
                    role: 'system',
                    content: `You are a customer name matcher.
Given unresolved raw customer names and a customer list, match each raw name to the best customer.
Raw names can be short/abbreviated versions.
Rules:
- Match only when reasonably confident.
- If uncertain, return null customerId for that raw name.
- customerId must come from candidate list exactly.
Return JSON only in this format:
{
  "matches": [
    { "rawName": "xxx", "customerId": "123" },
    { "rawName": "yyy", "customerId": null }
  ]
}`
                },
                {
                    role: 'user',
                    content: JSON.stringify({
                        unresolvedNames,
                        customers: compactCustomers
                    })
                }
            ];

            const aiResponse = await api.chatWithAI(messages);
            const content = aiResponse?.content || '';
            const jsonMatch = content.match(/\{[\s\S]*\}/);
            if (!jsonMatch) return result;

            const parsed = JSON.parse(jsonMatch[0]);
            const allowedIds = new Set(compactCustomers.map((c) => c.id));
            const matches = Array.isArray(parsed?.matches) ? parsed.matches : [];
            matches.forEach((item: any) => {
                const rawName = String(item?.rawName || '').trim();
                const customerId = item?.customerId == null ? '' : String(item.customerId).trim();
                if (!rawName || !customerId || !allowedIds.has(customerId)) return;
                result.set(toNormalized(rawName), customerId);
            });
        } catch (error) {
            console.warn('Active AI customer matching failed, fallback to exact mapping.', error);
        }

        return result;
    }, []);

    const handleImportFile = useCallback(async (file: File) => {
        if (!file) return;
        try {
            setIsParsingImport(true);
            setImportFileName(file.name);
            const buffer = await file.arrayBuffer();
            const workbook = XLSX.read(buffer, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 });
            if (rows.length < 2) {
                showError('Import file is empty.');
                setImportPreviewRows([]);
                return;
            }

            const header = (rows[0] || []).map((h) => toNormalized(h));
            const findColumn = (name: string) => header.findIndex((h) => h === name);
            const titleIdx = findColumn('title');
            const creatorIdx = findColumn('creator');
            const assigneeIdx = findColumn('assignee');
            const customersIdx = findColumn('customers');
            const descIdx = findColumn('description');

            if (titleIdx < 0) {
                showError('Missing required column: title');
                return;
            }

            let memberSource = members;
            if (!memberSource.length) {
                const dir = await api.getMemberSimpleDirectory().catch(() => []);
                memberSource = Array.isArray(dir) ? dir.map(directoryMemberToSalesMemberStub) : [];
            }
            const memberByName = new Map<string, SalesMember>();
            memberSource.forEach((m) => memberByName.set(toNormalized(m.name), m));
            const customerByName = new Map<string, Customer>();
            customers.forEach((c) => {
                customerByName.set(toNormalized(c.shortName), c);
                customerByName.set(toNormalized(c.companyName), c);
            });

            const sourceRows = rows.slice(1);
            const parsedRows: ParsedImportRow[] = [];
            let skippedRows = 0;
            const unresolvedNames = new Set<string>();

            sourceRows.forEach((row, index) => {
                const title = String(row[titleIdx] || '').trim();
                if (!title) {
                    skippedRows += 1;
                    return;
                }
                const creatorName = creatorIdx >= 0 ? String(row[creatorIdx] || '').trim() : '';
                const assigneeName = assigneeIdx >= 0 ? String(row[assigneeIdx] || '').trim() : '';
                const customersRaw = customersIdx >= 0 ? String(row[customersIdx] || '').trim() : '';
                const description = descIdx >= 0 ? String(row[descIdx] || '').trim() : '';
                const customerNames = customersRaw
                    ? customersRaw.split(',').map((name) => name.trim()).filter(Boolean)
                    : [];

                customerNames.forEach((name) => {
                    if (!customerByName.get(toNormalized(name))) {
                        unresolvedNames.add(name);
                    }
                });

                parsedRows.push({
                    rowNumber: index + 2,
                    title,
                    creatorName,
                    assigneeName,
                    customerNames,
                    description
                });
            });

            const aiCustomerMatches = await resolveCustomersWithActiveAI(Array.from(unresolvedNames), customers);
            const customerById = new Map<string, Customer>();
            customers.forEach((c) => customerById.set(String(c.id), c));

            const previewRows: RDTaskImportPreviewRow[] = [];
            parsedRows.forEach((row) => {
                const creatorMember = row.creatorName ? memberByName.get(toNormalized(row.creatorName)) : null;
                const assigneeMember = row.assigneeName ? memberByName.get(toNormalized(row.assigneeName)) : null;

                const customerIds: string[] = [];
                const unresolvedCustomers: string[] = [];

                row.customerNames.forEach((name) => {
                    const normalized = toNormalized(name);
                    const exact = customerByName.get(normalized);
                    if (exact?.id != null) {
                        customerIds.push(String(exact.id));
                        return;
                    }

                    const aiMatchedId = aiCustomerMatches.get(normalized);
                    if (aiMatchedId && customerById.has(aiMatchedId)) {
                        customerIds.push(aiMatchedId);
                        return;
                    }

                    unresolvedCustomers.push(name);
                });

                const payload: Partial<RDTask> = {
                    projectId: project?.id || importProjectId,
                    title: row.title,
                    description: row.description,
                    status: 'New',
                    priority: 'Medium',
                    category: 'Product Demand',
                    assignedTo: assigneeMember ? String(assigneeMember.id) : '',
                    createdBy: creatorMember ? String(creatorMember.id) : undefined,
                    customerIds
                };

                previewRows.push({
                    rowNumber: row.rowNumber,
                    title: row.title,
                    creatorName: row.creatorName,
                    assigneeName: row.assigneeName,
                    customerNames: row.customerNames,
                    unresolvedCreator: !!row.creatorName && !creatorMember,
                    unresolvedAssignee: !!row.assigneeName && !assigneeMember,
                    unresolvedCustomers,
                    payload
                });
            });

            if (previewRows.length === 0) {
                showError('No valid rows found to import.');
                setImportPreviewRows([]);
                return;
            }

            setImportSkippedRows(skippedRows);
            setImportPreviewRows(previewRows);
        } catch (error) {
            console.error('Failed to import RD tasks', error);
            showError('Failed to import tasks from Excel file.');
        } finally {
            setIsParsingImport(false);
        }
    }, [customers, importProjectId, members, project?.id, resolveCustomersWithActiveAI, showError]);

    const handleConfirmImport = useCallback(async () => {
        if (importPreviewRows.length === 0) {
            showError('Please upload a valid file first.');
            return;
        }

        try {
            setIsImporting(true);
            await Promise.all(importPreviewRows.map((row) => api.createRDTask(row.payload)));
            await loadTasks();
            showSuccess(
                `Imported ${importPreviewRows.length} task(s)` +
                `${importSkippedRows > 0 ? `, skipped ${importSkippedRows} empty title row(s)` : ''}` +
                `${unresolvedPreviewRows.length > 0 ? `, ${unresolvedPreviewRows.length} row(s) had unresolved mapping` : ''}.`
            );
            setIsImportModalOpen(false);
            resetImportState();
        } catch (error) {
            console.error('Failed to import RD tasks', error);
            showError('Failed to import tasks from Excel file.');
        } finally {
            setIsImporting(false);
        }
    }, [importPreviewRows, importSkippedRows, loadTasks, resetImportState, showError, showSuccess, unresolvedPreviewRows.length]);

    return {
        isImporting,
        isImportModalOpen,
        setIsImportModalOpen,
        isParsingImport,
        importFileName,
        importSkippedRows,
        importPreviewRows,
        blockUnresolvedRows,
        setBlockUnresolvedRows,
        importInputRef,
        unresolvedPreviewRows,
        importBlockedByStrictMode,
        handleCloseImportModal,
        handleImportFile,
        handleConfirmImport
    };
}
