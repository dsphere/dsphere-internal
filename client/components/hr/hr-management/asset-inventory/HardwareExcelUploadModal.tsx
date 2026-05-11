import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle, Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';

export type HardwareExcelImportPayload = {
  name: string;
  no: string;
  status: 'IN_USE' | 'SOLD' | 'UNUSED' | 'FOR_SALE' | 'SCRAP';
  assetType: 'FIXED_ASSET' | 'CONSUMABLE';
  category: 'LAPTOP' | 'DISPLAYER' | 'MAINFRAME_BOX' | 'MOUSE' | 'MOBILE_PHONE' | 'DOCKING_STATION' | 'HARDDISK' | 'PRINTER' | 'PAPER_SHREDDER' | 'TV_SET' | 'SERVER' | 'ROUTER' | 'BALER';
  model: string;
  color: string;
  screenSize: string;
  operationSystem: 'WINDOWS' | 'MAC' | 'LINUX' | 'ANDROID' | 'IOS' | null;
  chipType: 'INTEL' | 'ARMS' | 'APPLE_M1' | 'APPLE_M2' | 'APPLE_M3' | 'APPLE_M4' | 'APPLE_M5' | 'APPLE_M6' | 'APPLE_M7' | null;
  costCurrency: 'CNY' | 'USD' | 'EUR';
  purchaseDate: string | null;
  cost: number | null;
  owner: string;
  location: string;
  account: string;
  password: string;
  notes: string;
};

type ParsedRow = {
  rowIndex: number;
  payload: HardwareExcelImportPayload | null;
  error: string | null;
};

interface HardwareExcelUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  tt: (key: string, fallback: string) => string;
  onConfirm: (rows: HardwareExcelImportPayload[]) => Promise<void>;
}

const getCell = (row: Record<string, any>, aliases: string[]): string => {
  for (const key of aliases) {
    if (Object.prototype.hasOwnProperty.call(row, key) && row[key] != null) {
      return String(row[key]).trim();
    }
  }
  return '';
};

const enumFromMap = <T extends string>(raw: string, map: Record<string, T>, fallback: T): T => {
  const key = String(raw || '').trim().toUpperCase().replace(/\s+/g, '_');
  return map[key] || fallback;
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

const HardwareExcelUploadModal: React.FC<HardwareExcelUploadModalProps> = ({
  isOpen,
  onClose,
  tt,
  onConfirm
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const validRows = useMemo(
    () => parsedRows.filter((row) => row.payload).map((row) => row.payload as HardwareExcelImportPayload),
    [parsedRows]
  );
  const invalidRows = useMemo(
    () => parsedRows.filter((row) => !row.payload),
    [parsedRows]
  );

  if (!isOpen) return null;

  const handleClose = () => {
    if (isSaving) return;
    setFile(null);
    setParsedRows([]);
    setError('');
    onClose();
  };

  const handleDownloadTemplate = () => {
    const headers = [[
      'Name*',
      'No*',
      'Status',
      'Asset Type',
      'Category',
      'Model',
      'Color',
      'Screen Size',
      'Operation System',
      'Chip Type',
      'Cost Currency',
      'Purchase Date',
      'Cost',
      'Owner',
      'Location',
      'Account',
      'Password',
      'Notes'
    ]];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(headers);
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, 'Hardware_Import_Template.xlsx');
  };

  const parseFile = async (selectedFile: File) => {
    setError('');
    try {
      const data = await selectedFile.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, { defval: '' });

      const statusMap: Record<string, HardwareExcelImportPayload['status']> = {
        IN_USE: 'IN_USE',
        INUSE: 'IN_USE',
        IN_USE_: 'IN_USE',
        SOLD: 'SOLD',
        UNUSED: 'UNUSED',
        FOR_SALE: 'FOR_SALE',
        FORSALE: 'FOR_SALE',
        SCRAP: 'SCRAP',
        'IN_USE(在用)': 'IN_USE',
        '在用': 'IN_USE',
        '已售': 'SOLD',
        '闲置': 'UNUSED',
        '待售': 'FOR_SALE',
        '报废': 'SCRAP'
      };
      const assetTypeMap: Record<string, HardwareExcelImportPayload['assetType']> = {
        FIXED_ASSET: 'FIXED_ASSET',
        FIXEDASSET: 'FIXED_ASSET',
        CONSUMABLE: 'CONSUMABLE',
        '固定资产': 'FIXED_ASSET',
        '耗材': 'CONSUMABLE'
      };
      const categoryMap: Record<string, HardwareExcelImportPayload['category']> = {
        LAPTOP: 'LAPTOP',
        DISPLAYER: 'DISPLAYER',
        MAINFRAME_BOX: 'MAINFRAME_BOX',
        MAINFRAMEBOX: 'MAINFRAME_BOX',
        MOUSE: 'MOUSE',
        MOBILE_PHONE: 'MOBILE_PHONE',
        MOBILEPHONE: 'MOBILE_PHONE',
        DOCKING_STATION: 'DOCKING_STATION',
        DOCKINGSTATION: 'DOCKING_STATION',
        HARDDISK: 'HARDDISK',
        PRINTER: 'PRINTER',
        PAPER_SHREDDER: 'PAPER_SHREDDER',
        PAPERSHREDDER: 'PAPER_SHREDDER',
        TV_SET: 'TV_SET',
        TVSET: 'TV_SET',
        SERVER: 'SERVER',
        ROUTER: 'ROUTER',
        BALER: 'BALER',
        '笔记本': 'LAPTOP',
        '显示器': 'DISPLAYER',
        '主机箱': 'MAINFRAME_BOX',
        '鼠标': 'MOUSE',
        '手机': 'MOBILE_PHONE',
        '扩展坞': 'DOCKING_STATION',
        '硬盘': 'HARDDISK',
        '打印机': 'PRINTER',
        '碎纸机': 'PAPER_SHREDDER',
        '电视机': 'TV_SET',
        '服务器': 'SERVER',
        '路由器': 'ROUTER',
        '打包机': 'BALER'
      };
      const osMap: Record<string, HardwareExcelImportPayload['operationSystem']> = {
        WINDOWS: 'WINDOWS',
        MAC: 'MAC',
        LINUX: 'LINUX',
        ANDROID: 'ANDROID',
        IOS: 'IOS'
      };
      const chipMap: Record<string, HardwareExcelImportPayload['chipType']> = {
        INTEL: 'INTEL',
        ARMS: 'ARMS',
        APPLE_M1: 'APPLE_M1',
        APPLE_M2: 'APPLE_M2',
        APPLE_M3: 'APPLE_M3',
        APPLE_M4: 'APPLE_M4',
        APPLE_M5: 'APPLE_M5',
        APPLE_M6: 'APPLE_M6',
        APPLE_M7: 'APPLE_M7'
      };
      const currencyMap: Record<string, HardwareExcelImportPayload['costCurrency']> = {
        CNY: 'CNY',
        RMB: 'CNY',
        USD: 'USD',
        EUR: 'EUR'
      };

      const parsed: ParsedRow[] = rows.map((row, index) => {
        const name = getCell(row, ['Name*', 'Name', 'name', '名称']);
        const no = getCell(row, ['No*', 'No', 'no', '编号']);
        if (!name || !no) {
          return {
            rowIndex: index + 2,
            payload: null,
            error: tt('hr.assetInventory.hardware.import.rowRequired', 'Name and No are required')
          };
        }
        const status = enumFromMap(getCell(row, ['Status', 'status', '状态']), statusMap, 'IN_USE');
        const assetType = enumFromMap(getCell(row, ['Asset Type', 'assetType', '资产类型']), assetTypeMap, 'FIXED_ASSET');
        const category = enumFromMap(getCell(row, ['Category', 'category', '类别']), categoryMap, 'LAPTOP');
        const operationSystemRaw = getCell(row, ['Operation System', 'operationSystem', '操作系统']);
        const chipTypeRaw = getCell(row, ['Chip Type', 'chipType', '芯片类型']);
        const operationSystem = operationSystemRaw ? enumFromMap(operationSystemRaw, osMap, 'WINDOWS') : null;
        const chipType = chipTypeRaw ? enumFromMap(chipTypeRaw, chipMap, 'INTEL') : null;
        const costCurrency = enumFromMap(getCell(row, ['Cost Currency', 'costCurrency', '币种']), currencyMap, 'CNY');
        const payload: HardwareExcelImportPayload = {
          name,
          no,
          status,
          assetType,
          category,
          model: getCell(row, ['Model', 'model', '型号']),
          color: getCell(row, ['Color', 'color', '颜色']),
          screenSize: getCell(row, ['Screen Size', 'screenSize', '屏幕尺寸']),
          operationSystem,
          chipType,
          costCurrency,
          purchaseDate: toDateOnly(row['Purchase Date'] ?? row.purchaseDate ?? row['采购日期']),
          cost: toNumber(getCell(row, ['Cost', 'cost', '成本'])),
          owner: getCell(row, ['Owner', 'owner', '所属人']),
          location: getCell(row, ['Location', 'location', '位置']),
          account: getCell(row, ['Account', 'account', '账号']),
          password: getCell(row, ['Password', 'password', '密码']),
          notes: getCell(row, ['Notes', 'notes', '备注'])
        };
        return { rowIndex: index + 2, payload, error: null };
      });

      setParsedRows(parsed);
      if (parsed.length === 0) {
        setError(tt('hr.assetInventory.hardware.import.empty', 'No rows found in file'));
      }
    } catch {
      setParsedRows([]);
      setError(tt('hr.assetInventory.hardware.import.parseFailed', 'Failed to parse Excel file'));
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
    try {
      await onConfirm(validRows);
      handleClose();
    } catch (err: any) {
      setError(String(err?.message || tt('hr.assetInventory.hardware.import.saveFailed', 'Failed to import hardware records')));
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
                <h2 className="text-xl font-bold text-gray-900">{tt('hr.assetInventory.hardware.import.title', 'Upload Hardware Excel')}</h2>
                <p className="text-sm text-gray-600">{tt('hr.assetInventory.hardware.import.subtitle', 'Parse hardware list from Excel and bulk create records')}</p>
              </div>
            </div>
            <button type="button" onClick={handleClose} disabled={isSaving} className="p-2 rounded-full hover:bg-white/60 text-gray-500 disabled:opacity-50">
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-blue-100 bg-blue-50 p-3">
              <div className="text-sm text-blue-800">{tt('hr.assetInventory.hardware.import.templateHint', 'Download template and keep first-row headers unchanged')}</div>
              <button type="button" onClick={handleDownloadTemplate} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50">
                <Download size={14} />
                {tt('hr.assetInventory.hardware.import.downloadTemplate', 'Download Template')}
              </button>
            </div>

            <div className="rounded-xl border-2 border-dashed border-gray-300 p-6 text-center">
              <input
                id="hardware-excel-file-input"
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleFileChange}
              />
              <label htmlFor="hardware-excel-file-input" className="cursor-pointer flex flex-col items-center gap-2">
                <Upload size={30} className="text-gray-400" />
                <p className="text-sm text-gray-700">{tt('hr.assetInventory.hardware.import.selectFile', 'Select .xlsx or .xls file')}</p>
                <p className="text-xs text-gray-500">{file ? file.name : tt('hr.assetInventory.hardware.import.fileHint', 'Only one file each import')}</p>
              </label>
            </div>

            {parsedRows.length > 0 && (
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <div className="text-sm text-gray-700">
                  {tt('hr.assetInventory.hardware.import.summary', 'Valid: {valid}, Invalid: {invalid}')
                    .replace('{valid}', String(validRows.length))
                    .replace('{invalid}', String(invalidRows.length))}
                </div>
                {invalidRows.length > 0 ? (
                  <div className="mt-2 space-y-1 max-h-36 overflow-y-auto">
                    {invalidRows.map((row) => (
                      <div key={`invalid-${row.rowIndex}`} className="text-xs text-red-600">
                        {tt('hr.assetInventory.hardware.import.rowError', 'Row {row}: {message}')
                          .replace('{row}', String(row.rowIndex))
                          .replace('{message}', String(row.error || ''))}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}

            {error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2">
                <AlertTriangle size={16} />
                <span>{error}</span>
              </div>
            ) : null}
          </div>

          <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
            <div className="text-sm text-gray-600 inline-flex items-center gap-2">
              <CheckCircle size={16} className="text-green-600" />
              <span>{tt('hr.assetInventory.hardware.import.readyCount', '{count} rows ready to import').replace('{count}', String(validRows.length))}</span>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={handleClose} disabled={isSaving} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors text-sm font-medium disabled:opacity-50">
                {tt('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={validRows.length === 0 || isSaving}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                {tt('hr.assetInventory.hardware.import.confirm', 'Import Hardware')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default HardwareExcelUploadModal;
