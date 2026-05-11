import React from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { ChevronLeft, ChevronRight, Inbox, Send, File, Trash2, Archive, Tag, PenSquare } from 'lucide-react';
import UiButton from '../../../uicontrols/UiButton';
import { GmailFolder, GmailLabel } from './types';

interface GmailLeftRailProps {
  collapsed: boolean;
  folders: GmailFolder[];
  labels: GmailLabel[];
  selectedFolderPath: string;
  selectedLabelId: number | null;
  onToggle: () => void;
  onCompose: () => void;
  onSelectFolder: (folderPath: string) => void;
  onSelectLabel: (labelId: number | null) => void;
}

const folderIconByType = (folderType?: string) => {
  const key = String(folderType || '').toLowerCase();
  if (key === 'inbox') return Inbox;
  if (key === 'sent') return Send;
  if (key === 'drafts') return File;
  if (key === 'trash') return Trash2;
  if (key === 'archive') return Archive;
  return Tag;
};

const GmailLeftRail: React.FC<GmailLeftRailProps> = ({
  collapsed,
  folders,
  labels,
  selectedFolderPath,
  selectedLabelId,
  onToggle,
  onCompose,
  onSelectFolder,
  onSelectLabel
}) => {
  const { t } = useLanguage();
  const systemFolders = folders.filter((folder) => ['inbox', 'sent', 'drafts', 'trash', 'archive'].includes(String(folder.type || '').toLowerCase()));
  const customFolders = folders.filter((folder) => !['inbox', 'sent', 'drafts', 'trash', 'archive'].includes(String(folder.type || '').toLowerCase()));

  return (
    <aside className={`${collapsed ? 'w-16' : 'w-64'} shrink-0 border-r border-gray-200 bg-gray-50/90 h-full min-h-0 flex flex-col transition-all duration-200`}>
      <div className="h-16 px-3 flex items-center justify-between">
        {!collapsed ? (
          <UiButton
            type="button"
            onClick={onCompose}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-blue-100 text-blue-800 hover:bg-blue-200 font-medium text-sm"
          >
            <PenSquare size={15} />
            {t('email.leftRail.compose')}
          </UiButton>
        ) : (
          <UiButton
            type="button"
            onClick={onCompose}
            className="w-10 h-10 rounded-xl bg-blue-100 text-blue-800 hover:bg-blue-200 flex items-center justify-center"
            title={t('email.leftRail.compose')}
          >
            <PenSquare size={15} />
          </UiButton>
        )}
        <UiButton
          type="button"
          onClick={onToggle}
          className="p-2 rounded-full text-gray-500 hover:bg-gray-200"
          title={collapsed ? t('email.leftRail.expandRail') : t('email.leftRail.collapseRail')}
        >
          {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </UiButton>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-3 space-y-5">
        <div className="space-y-1">
          {systemFolders.map((folder) => {
            const Icon = folderIconByType(folder.type);
            const active = selectedFolderPath === folder.path && selectedLabelId == null;
            return (
              <UiButton
                key={folder.path}
                type="button"
                onClick={() => onSelectFolder(folder.path)}
                className={`w-full h-9 flex items-center ${collapsed ? 'justify-center' : 'gap-3 px-3'} rounded-r-full text-sm ${active ? 'bg-blue-100 text-blue-900 font-semibold' : 'text-gray-700 hover:bg-gray-200'}`}
                title={folder.name}
              >
                <Icon size={15} />
                {!collapsed ? <span className="truncate">{folder.name}</span> : null}
              </UiButton>
            );
          })}
        </div>

        {!collapsed && customFolders.length > 0 ? (
          <div className="space-y-1">
            <div className="px-3 text-xs uppercase tracking-wide text-gray-500 font-semibold">{t('email.leftRail.folders')}</div>
            {customFolders.map((folder) => (
              <UiButton
                key={folder.path}
                type="button"
                onClick={() => onSelectFolder(folder.path)}
                className={`w-full h-9 flex items-center gap-3 px-3 rounded-r-full text-sm ${selectedFolderPath === folder.path && selectedLabelId == null ? 'bg-blue-100 text-blue-900 font-semibold' : 'text-gray-700 hover:bg-gray-200'}`}
                title={folder.name}
              >
                <Tag size={15} />
                <span className="truncate">{folder.name}</span>
              </UiButton>
            ))}
          </div>
        ) : null}

        {!collapsed && labels.length > 0 ? (
          <div className="space-y-1">
            <div className="px-3 text-xs uppercase tracking-wide text-gray-500 font-semibold">{t('email.leftRail.labels')}</div>
            {labels.map((label) => (
              <UiButton
                key={label.id}
                type="button"
                onClick={() => onSelectLabel(label.id)}
                className={`w-full h-9 flex items-center gap-3 px-3 rounded-r-full text-sm ${selectedLabelId === label.id ? 'bg-blue-100 text-blue-900 font-semibold' : 'text-gray-700 hover:bg-gray-200'}`}
                title={label.displayName}
              >
                <span className="w-2 h-2 rounded-full bg-gray-400" />
                <span className="truncate">{label.displayName}</span>
              </UiButton>
            ))}
          </div>
        ) : null}
      </div>
    </aside>
  );
};

export default GmailLeftRail;
