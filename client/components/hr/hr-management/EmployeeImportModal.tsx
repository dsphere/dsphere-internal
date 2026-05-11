import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle, Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { api } from '../../../services/api';

export type EmployeeExcelImportPayload = {
  employeeNo: string;
  userName: string;
  userEmail: string;
  phone?: string;
  gender?: string;
  birthDate?: string;
  nation?: string;
  maritalStatus?: string;
  politicsStatus?: string;
  chineseIdNumber?: string;
  idExpiryDate?: string;
  orgName?: string;
  positionId?: string;
  lineManagerName?: string;
  joinDate: string;
  firstWorkingDate: string;
  employmentStatus?: string;
  probationEndDate?: string;
  bankName: string;
  bankCardNumber: string;
  educationLevel?: string;
  universityName?: string;
  enrollmentDate?: string;
  graduationDate?: string;
  major?: string;
  degree?: string;
  emergencyContactName?: string;
  emergencyContactRelationship?: string;
  emergencyContactPhone?: string;
  emergencyContactAddress?: string;
  contractType?: string;
  contractStartDate?: string;
  contractEndDate?: string;
  socialSecurityPaymentLocation?: string;
  socialSecurityContributionBase?: number;
};

type ParsedRow = {
  rowIndex: number;
  payload: EmployeeExcelImportPayload | null;
  error: string | null;
};

interface EmployeeImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess?: () => void;
  tt: (key: string, fallback: string) => string;
}

const getCell = (row: Record<string, any>, aliases: string[]): string => {
  for (const key of aliases) {
    if (Object.prototype.hasOwnProperty.call(row, key) && row[key] != null) {
      return String(row[key]).trim();
    }
  }
  return '';
};

const toDateOnly = (raw: any): string | null => {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (!parsed) return null;
    const m = String(parsed.m).padStart(2, '0');
    const d = String(parsed.d).padStart(2, '0');
    return `${parsed.y}-${m}-${d}`;
  }
  const value = String(raw).trim();
  if (!value) return null;
  const maybeSerial = Number(value);
  if (
    Number.isFinite(maybeSerial) &&
    value === String(maybeSerial) &&
    !value.includes('-') &&
    !value.includes('/')
  ) {
    const parsed = XLSX.SSF.parse_date_code(maybeSerial);
    if (parsed) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  const normalized = value.replace(/\//g, '-');
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
};

const toNumber = (raw: string): number | null => {
  const value = String(raw || '').trim();
  if (!value) return null;
  const cleaned = value.replace(/,/g, '');
  const numberValue = Number(cleaned);
  return Number.isFinite(numberValue) ? numberValue : null;
};

const interpolate = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

const EmployeeImportModal: React.FC<EmployeeImportModalProps> = ({
  isOpen,
  onClose,
  onImportSuccess,
  tt
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [importDetailLines, setImportDetailLines] = useState<string[]>([]);

  const validRows = useMemo(
    () => parsedRows.filter((row) => row.payload).map((row) => row.payload as EmployeeExcelImportPayload),
    [parsedRows]
  );
  const invalidRows = useMemo(
    () => parsedRows.filter((row) => !row.payload),
    [parsedRows]
  );

  const mapServerImportError = (code: string) => {
    const trimmed = String(code || '').trim();
    if (/^[A-Z][A-Z0-9_]*$/.test(trimmed)) {
      return tt(`hr.employeeImport.error.${trimmed}`, trimmed);
    }
    return trimmed;
  };

  if (!isOpen) return null;

  const handleClose = () => {
    if (isSaving) return;
    setFile(null);
    setParsedRows([]);
    setError('');
    setImportDetailLines([]);
    onClose();
  };

  const handleImportConfirm = async (employees: EmployeeExcelImportPayload[]) => {
    const result = await api.importHRMEmployees({ employees });
    if (result.failed > 0) {
      const lines = (result.results || [])
        .filter((r) => !r.success)
        .slice(0, 20)
        .map((r) => {
          const label = [r.employeeNo, r.userName].filter(Boolean).join(' / ') || '?';
          const errText = (r.errors || []).map(mapServerImportError).join('; ');
          return `${label}: ${errText}`;
        });
      setImportDetailLines(lines);
      setError(
        interpolate(tt('hr.employeeImport.partialResult', 'Imported {success} rows, {failed} failed.'), {
          success: result.success,
          failed: result.failed
        })
      );
      if (result.success > 0) {
        onImportSuccess?.();
      }
      return result;
    }
    setImportDetailLines([]);
    onImportSuccess?.();
    return result;
  };

  const handleDownloadTemplate = () => {
    const headers = [[
      '工号*',
      '姓名*',
      '邮箱*',
      '手机号',
      '性别',
      '出生日期',
      '民族',
      '婚姻状况',
      '政治面貌',
      '身份证号',
      '组织',
      '职位',
      '直属经理',
      '入职日期*',
      '首次参加工作日期*',
      '雇佣状态',
      '试用期结束日期',
      '开户行*',
      '银行卡号*',
      '学历',
      '毕业院校',
      '入学日期',
      '毕业日期',
      '专业',
      '学位',
      '紧急联系人姓名',
      '紧急联系人关系',
      '紧急联系人电话',
      '紧急联系人地址',
      '合同类型',
      '合同开始日期',
      '合同结束日期',
      '社保缴纳地',
      '社保缴费基数'
    ]];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(headers);
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, 'Employee_Import_Template.xlsx');
  };

  const parseFile = async (selectedFile: File) => {
    setError('');
    setImportDetailLines([]);
    try {
      const data = await selectedFile.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, { defval: '' });

      const parsed: ParsedRow[] = rows.map((row, index) => {
        const employeeNo = getCell(row, ['工号*', '工号', 'employeeNo', 'Employee No']);
        const userName = getCell(row, ['姓名*', '姓名', 'userName', 'Name']);
        const userEmail = getCell(row, ['邮箱*', '邮箱', 'userEmail', 'Email']);
        const joinDateRaw =
          row['入职日期*'] ?? row['入职日期'] ?? row.joinDate ?? row['Join Date'];
        const firstWorkingRaw =
          row['首次参加工作日期*'] ?? row['首次参加工作日期'] ?? row.firstWorkingDate ?? row['First Working Date'];
        const joinDate = toDateOnly(joinDateRaw) ?? getCell(row, ['入职日期*', '入职日期', 'joinDate', 'Join Date']);
        const firstWorkingDate =
          toDateOnly(firstWorkingRaw) ??
          getCell(row, ['首次参加工作日期*', '首次参加工作日期', 'firstWorkingDate', 'First Working Date']);
        const bankName = getCell(row, ['开户行*', '开户行', 'bankName', 'Bank Name']);
        const bankCardNumber = getCell(row, ['银行卡号*', '银行卡号', 'bankCardNumber', 'Bank Card Number']);

        if (!employeeNo || !userName || !userEmail || !joinDate || !firstWorkingDate || !bankName || !bankCardNumber) {
          return {
            rowIndex: index + 2,
            payload: null,
            error: tt(
              'hr.employeeImport.parse.requiredFields',
              'Required fields are missing: employee number, name, email, join date, first working date, bank name, and bank card number.'
            )
          };
        }

        if (firstWorkingDate && joinDate) {
          const firstWorkingDateObj = new Date(firstWorkingDate);
          const joinDateObj = new Date(joinDate);
          if (firstWorkingDateObj > joinDateObj) {
            return {
              rowIndex: index + 2,
              payload: null,
              error: tt(
                'hr.employeeImport.parse.firstWorkingAfterJoin',
                'First working date cannot be later than join date.'
              )
            };
          }
        }

        const payload: EmployeeExcelImportPayload = {
          employeeNo,
          userName,
          userEmail,
          phone: getCell(row, ['手机号', 'phone', 'Phone']),
          gender: getCell(row, ['性别', 'gender', 'Gender']),
          birthDate: toDateOnly(row['出生日期'] ?? row.birthDate ?? row['Birth Date']),
          nation: getCell(row, ['民族', 'nation', 'Nation']),
          maritalStatus: getCell(row, ['婚姻状况', 'maritalStatus', 'Marital Status']),
          politicsStatus: getCell(row, ['政治面貌', 'politicsStatus', 'Politics Status']),
          chineseIdNumber: getCell(row, ['身份证号', 'chineseIdNumber', 'Chinese ID Number']),
          idExpiryDate: toDateOnly(row['身份证有效期'] ?? row.idExpiryDate ?? row['ID Expiry Date']),
          orgName: getCell(row, ['组织', 'orgName', 'Organization']),
          positionId: getCell(row, ['职位', 'positionId', 'Position']),
          lineManagerName: getCell(row, ['直属经理', 'lineManagerName', 'Line Manager']),
          joinDate,
          firstWorkingDate,
          employmentStatus: getCell(row, ['雇佣状态', 'employmentStatus', 'Employment Status']) || 'ACTIVE',
          probationEndDate: toDateOnly(row['试用期结束日期'] ?? row.probationEndDate ?? row['Probation End Date']),
          bankName,
          bankCardNumber,
          educationLevel: getCell(row, ['学历', 'educationLevel', 'Education Level']),
          universityName: getCell(row, ['毕业院校', 'universityName', 'University']),
          enrollmentDate: toDateOnly(row['入学日期'] ?? row.enrollmentDate ?? row['Enrollment Date']),
          graduationDate: toDateOnly(row['毕业日期'] ?? row.graduationDate ?? row['Graduation Date']),
          major: getCell(row, ['专业', 'major', 'Major']),
          degree: getCell(row, ['学位', 'degree', 'Degree']),
          emergencyContactName: getCell(row, ['紧急联系人姓名', 'emergencyContactName', 'Emergency Contact Name']),
          emergencyContactRelationship: getCell(row, [
            '紧急联系人关系',
            'emergencyContactRelationship',
            'Emergency Contact Relationship'
          ]),
          emergencyContactPhone: getCell(row, ['紧急联系人电话', 'emergencyContactPhone', 'Emergency Contact Phone']),
          emergencyContactAddress: getCell(row, ['紧急联系人地址', 'emergencyContactAddress', 'Emergency Contact Address']),
          contractType: getCell(row, ['合同类型', 'contractType', 'Contract Type']),
          contractStartDate: toDateOnly(row['合同开始日期'] ?? row.contractStartDate ?? row['Contract Start Date']),
          contractEndDate: toDateOnly(row['合同结束日期'] ?? row.contractEndDate ?? row['Contract End Date']),
          socialSecurityPaymentLocation: getCell(row, [
            '社保缴纳地',
            'socialSecurityPaymentLocation',
            'Social Security Payment Location'
          ]),
          socialSecurityContributionBase: toNumber(
            getCell(row, ['社保缴费基数', 'socialSecurityContributionBase', 'Social Security Contribution Base'])
          )
        };

        return { rowIndex: index + 2, payload, error: null };
      });

      setParsedRows(parsed);
      if (parsed.length === 0) {
        setError(tt('hr.employeeImport.emptyFile', 'No data rows found in the file.'));
      }
    } catch {
      setParsedRows([]);
      setError(tt('hr.employeeImport.parseFailed', 'Failed to parse the Excel file.'));
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0] || null;
    setFile(selectedFile);
    setParsedRows([]);
    if (selectedFile) {
      void parseFile(selectedFile);
    }
  };

  const handleConfirm = async () => {
    if (validRows.length === 0) return;
    setIsSaving(true);
    setError('');
    setImportDetailLines([]);
    try {
      const result = await handleImportConfirm(validRows);
      if (result.failed === 0) {
        handleClose();
      }
    } catch (err: any) {
      setError(String(err?.message || tt('hr.employeeImport.importFailed', 'Failed to import employee records.')));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in" onClick={handleClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col animate-scale-in">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-indigo-50 to-blue-50 flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-blue-500 flex items-center justify-center">
                <FileSpreadsheet className="text-white" size={20} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">{tt('hr.employeeImport.title', 'Import Employee Records')}</h2>
                <p className="text-sm text-gray-600">
                  {tt(
                    'hr.employeeImport.subtitle',
                    'Parse an Excel file and bulk import or update employee profiles for existing user accounts.'
                  )}
                </p>
              </div>
            </div>
            <button type="button" onClick={handleClose} disabled={isSaving} className="p-2 rounded-full hover:bg-white/60 text-gray-500 disabled:opacity-50">
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-blue-100 bg-blue-50 p-3">
              <div className="text-sm text-blue-800">{tt('hr.employeeImport.templateHint', 'Download the template and keep the first row as headers.')}</div>
              <button type="button" onClick={handleDownloadTemplate} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50">
                <Download size={14} />
                {tt('hr.employeeImport.downloadTemplate', 'Download Template')}
              </button>
            </div>

            <div className="rounded-xl border-2 border-dashed border-gray-300 p-6 text-center">
              <input
                id="employee-excel-file-input"
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleFileChange}
              />
              <label htmlFor="employee-excel-file-input" className="cursor-pointer flex flex-col items-center gap-2">
                <Upload size={30} className="text-gray-400" />
                <p className="text-sm text-gray-700">{tt('hr.employeeImport.selectFile', 'Select .xlsx or .xls file')}</p>
                <p className="text-xs text-gray-500">{file ? file.name : tt('hr.employeeImport.fileHint', 'One file per import')}</p>
              </label>
            </div>

            {parsedRows.length > 0 && (
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <div className="text-sm text-gray-700">
                  {interpolate(tt('hr.employeeImport.summaryValid', 'Valid: {valid}, Invalid: {invalid}'), {
                    valid: validRows.length,
                    invalid: invalidRows.length
                  })}
                </div>
                {invalidRows.length > 0 ? (
                  <div className="mt-2 space-y-1 max-h-36 overflow-y-auto">
                    {invalidRows.map((row) => (
                      <div key={`invalid-${row.rowIndex}`} className="text-xs text-red-600">
                        {interpolate(tt('hr.employeeImport.rowError', 'Row {row}: {message}'), {
                          row: String(row.rowIndex),
                          message: String(row.error || '')
                        })}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}

            {error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={16} className="flex-shrink-0" />
                  <span>{error}</span>
                </div>
                {importDetailLines.length > 0 ? (
                  <ul className="list-disc pl-5 space-y-1 text-xs max-h-40 overflow-y-auto">
                    {importDetailLines.map((line, i) => (
                      <li key={`import-err-${i}`}>{line}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
            <div className="text-sm text-gray-600 inline-flex items-center gap-2">
              <CheckCircle size={16} className="text-green-600" />
              <span>
                {interpolate(tt('hr.employeeImport.readyCount', '{count} rows ready to import'), {
                  count: validRows.length
                })}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={handleClose} disabled={isSaving} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors text-sm font-medium disabled:opacity-50">
                {tt('hr.employeeImport.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={validRows.length === 0 || isSaving}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                {tt('hr.employeeImport.confirm', 'Import Employees')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default EmployeeImportModal;
