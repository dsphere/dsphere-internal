import React, { useState, useRef, useEffect } from 'react';
import { Users, CheckCircle, Send, RefreshCw, AlertTriangle, Unlink, Clock, ChevronDown, MessageCircle, Rocket } from 'lucide-react';
import { createPortal } from 'react-dom';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';

interface FeishuHeaderActionsProps {
  entityType: 'project' | 'iteration';
  binding: any;
  loading: boolean;
  creating: boolean;
  pushing: boolean;
  sendingNotice: boolean;
  sendingDeadline?: boolean;
  onCreateGroup: () => void;
  onPush?: () => void;
  onSendNotice?: () => void;
  onSendDeadlineAlert?: () => void;
  onSendStartCard?: () => void;
  sendingStartCard?: boolean;
  onDelete?: () => void;
  /** Render as flat menu items instead of a standalone dropdown (for use inside a parent menu). */
  menuVariant?: boolean;
}

const FeishuHeaderActions: React.FC<FeishuHeaderActionsProps> = ({
                                                                   entityType,
                                                                   binding,
                                                                   loading,
                                                                   creating,
                                                                   pushing,
                                                                   sendingNotice,
                                                                   sendingDeadline,
                                                                   onCreateGroup,
                                                                   onPush,
                                                                   onSendNotice,
                                                   onSendDeadlineAlert,
                                                   onSendStartCard,
                                                   sendingStartCard,
                                                   onDelete,
                                                   menuVariant,
                                                                 }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showRecreateConfirm, setShowRecreateConfirm] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  if (loading) return null;

  if (!binding) {
    return (
      <button
        type="button"
        onClick={onCreateGroup}
        disabled={creating}
        className={menuVariant
          ? 'w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed'
          : `${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} ${creating ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <MessageCircle size={14} className={menuVariant ? 'text-gray-400 shrink-0' : ''} />
        {creating ? '创建中...' : '飞书群'}
      </button>
    );
  }

  const busy = creating || pushing || sendingNotice || (sendingDeadline ?? false);

  const menuItems = (
    <>
      <div className="px-3 py-2 border-b border-gray-100">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <CheckCircle size={12} className="text-green-500 shrink-0" />
          <span className="truncate">{binding.group_name || '已绑定飞书群'}</span>
        </div>
      </div>

      {entityType === 'project' && onPush && (
        <button
          type="button"
          onClick={() => { setMenuOpen(false); onPush(); }}
          disabled={pushing}
          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {pushing ? <RefreshCw size={14} className="text-blue-500 animate-spin" /> : <Send size={14} className="text-blue-500" />}
          <span>{pushing ? '推送中...' : '推送同步'}</span>
        </button>
      )}

      {entityType === 'project' && onSendStartCard && (
        <button
          type="button"
          onClick={() => { setMenuOpen(false); onSendStartCard(); }}
          disabled={sendingStartCard}
          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {sendingStartCard ? <RefreshCw size={14} className="text-indigo-500 animate-spin" /> : <Rocket size={14} className="text-indigo-500" />}
          <span>{sendingStartCard ? '发送中...' : '发送启动卡片'}</span>
        </button>
      )}

      {entityType === 'iteration' && onSendNotice && (
        <button
          type="button"
          onClick={() => { setMenuOpen(false); onSendNotice(); }}
          disabled={sendingNotice}
          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {sendingNotice ? <RefreshCw size={14} className="text-blue-500 animate-spin" /> : <Send size={14} className="text-blue-500" />}
          <span>{sendingNotice ? '发送中...' : '发送通知'}</span>
        </button>
      )}

      {entityType === 'iteration' && onSendDeadlineAlert && (
        <button
          type="button"
          onClick={() => { setMenuOpen(false); onSendDeadlineAlert(); }}
          disabled={sendingDeadline}
          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {sendingDeadline ? <RefreshCw size={14} className="text-amber-500 animate-spin" /> : <Clock size={14} className="text-amber-500" />}
          <span>{sendingDeadline ? '发送中...' : '上线提醒'}</span>
        </button>
      )}

      <div className="border-t border-gray-100 mt-1 pt-1">
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setShowRecreateConfirm(true);
          }}
          disabled={creating}
          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2.5 text-amber-600 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Users size={14} />
          <span>{creating ? '创建中...' : '重新拉群'}</span>
        </button>

        {onDelete && (
          <button
            type="button"
            onClick={() => { setMenuOpen(false); onDelete(); }}
            className="w-full text-left px-3 py-2 text-sm hover:bg-red-50 flex items-center gap-2.5 text-red-500"
          >
            <Unlink size={14} />
            <span>解除绑定</span>
          </button>
        )}
      </div>
    </>
  );

  if (menuVariant) {
    return (
      <>
        {menuItems}
        {showRecreateConfirm && createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all scale-100">
              <div className="flex items-center gap-3 text-amber-600 mb-4">
                <div className="p-2 bg-amber-100 rounded-full">
                  <AlertTriangle size={24} />
                </div>
                <h3 className="text-xl font-bold">重新创建飞书群</h3>
              </div>
              <p className="text-gray-600 mb-6">
                当前已有绑定的飞书群，重新创建将替换现有群绑定。确定继续？
              </p>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowRecreateConfirm(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRecreateConfirm(false);
                    onCreateGroup();
                  }}
                  className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-medium transition-colors"
                >
                  确认重新创建
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </>
    );
  }

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen(v => !v)}
          className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} ${menuOpen ? 'bg-indigo-700' : ''}`}
        >
          <CheckCircle size={14} className="text-green-500" />
          <span className="max-w-[120px] truncate">飞书群</span>
          <ChevronDown size={14} className={`transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-full mt-1 w-56 bg-white border border-gray-200 rounded-xl shadow-lg z-50 py-1 animate-fade-in">
            {menuItems}
          </div>
        )}
      </div>

      {showRecreateConfirm && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all scale-100">
            <div className="flex items-center gap-3 text-amber-600 mb-4">
              <div className="p-2 bg-amber-100 rounded-full">
                <AlertTriangle size={24} />
              </div>
              <h3 className="text-xl font-bold">重新创建飞书群</h3>
            </div>
            <p className="text-gray-600 mb-6">
              当前已有绑定的飞书群，重新创建将替换现有群绑定。确定继续？
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowRecreateConfirm(false)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRecreateConfirm(false);
                  onCreateGroup();
                }}
                className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-medium transition-colors"
              >
                确认重新创建
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default FeishuHeaderActions;
