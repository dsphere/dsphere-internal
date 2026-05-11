/**
 * 飞书自动化群绑定面板（可复用）
 * 用于项目详情和迭代详情中展示飞书群绑定状态、自动化开关和操作按钮。
 */

import React, { useState, useEffect, useCallback } from 'react';
import { MessageSquare, Link2, ToggleLeft, ToggleRight, Trash2, RefreshCw, ExternalLink, Plus, Send } from 'lucide-react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';

interface FeishuBindingPanelProps {
  entityType: 'project' | 'iteration';
  entityId: number | string;
  entityName: string;
  memberUserIds?: number[];
}

interface BindingData {
  id: number;
  feishu_group_id: string;
  group_name: string;
  group_url: string | null;
  automation_enabled: boolean;
  created_at: string;
}

const FeishuBindingPanel: React.FC<FeishuBindingPanelProps> = ({
  entityType,
  entityId,
  entityName,
  memberUserIds,
}) => {
  const { showNotification } = useNotification();
  const [binding, setBinding] = useState<BindingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [sendingNotice, setSendingNotice] = useState(false);

  const loadBinding = useCallback(async () => {
    setLoading(true);
    try {
      const res = entityType === 'project'
        ? await api.getFeishuProjectBinding(entityId as number)
        : await api.getFeishuIterationBinding(entityId as string);
      setBinding(res.data || null);
    } catch {
      setBinding(null);
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    loadBinding();
  }, [loadBinding]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      let res: any;
      if (entityType === 'project') {
        res = await api.createFeishuProjectBinding(entityId as number, {
          projectName: entityName,
          memberUserIds,
        });
      } else {
        res = await api.createFeishuIterationBinding(entityId as string, {
          iterationName: entityName,
          memberUserIds,
        });
      }
      if (res?.success === false) {
        showNotification(res.message || '创建失败', 'error');
        return;
      }
      showNotification('飞书群创建成功', 'success');
      await loadBinding();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || '创建失败，请检查飞书配置';
      showNotification(msg, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async () => {
    if (!binding) return;
    setToggling(true);
    try {
      const newEnabled = !binding.automation_enabled;
      if (entityType === 'project') {
        await api.toggleFeishuProjectAutomation(entityId as number, newEnabled);
      } else {
        await api.toggleFeishuIterationAutomation(entityId as string, newEnabled);
      }
      setBinding(prev => prev ? { ...prev, automation_enabled: newEnabled } : prev);
      showNotification(newEnabled ? '自动化推送已开启' : '自动化推送已关闭', 'success');
    } catch (err: any) {
      showNotification('操作失败', 'error');
    } finally {
      setToggling(false);
    }
  };

  const handlePush = async () => {
    if (!binding || entityType !== 'project') return;
    setPushing(true);
    try {
      const res = await api.pushFeishuProjectProgress(entityId as number);
      if (res?.success === false) {
        showNotification(res.message || '推送失败', 'error');
        return;
      }
      showNotification('项目进展已推送到飞书群', 'success');
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || '推送失败，请检查飞书配置';
      showNotification(msg, 'error');
    } finally {
      setPushing(false);
    }
  };

  const handleSendStartNotice = async () => {
    if (!binding || entityType !== 'iteration') return;
    setSendingNotice(true);
    try {
      const res = await api.sendFeishuIterationStartNotice(entityId as string);
      if (res?.success === false) {
        showNotification(res.message || '发送失败', 'error');
        return;
      }
      showNotification('启动通知已发送到飞书群', 'success');
    } catch (err: any) {
      showNotification(err?.message || '发送失败', 'error');
    } finally {
      setSendingNotice(false);
    }
  };

  const handleDelete = async () => {
    if (!binding) return;
    if (!window.confirm('确定要解除飞书群绑定吗？解除后将停止自动化推送。')) return;
    try {
      if (entityType === 'project') {
        await api.removeFeishuProjectBinding(entityId as number);
      } else {
        await api.removeFeishuIterationBinding(entityId as string);
      }
      setBinding(null);
      showNotification('已解除绑定', 'success');
    } catch (err: any) {
      showNotification('操作失败', 'error');
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-4">
        <div className="flex items-center gap-2 text-gray-400">
          <RefreshCw size={16} className="animate-spin" />
          <span className="text-sm">加载飞书绑定...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      <div className="px-4 py-3 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <MessageSquare size={16} className="text-blue-600" />
          <span className="text-sm font-medium text-gray-800">飞书自动化推送</span>
        </div>
      </div>

      <div className="p-4">
        {binding ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 size={14} className="text-green-600" />
                <span className="text-sm text-gray-700">{binding.group_name}</span>
              </div>
              {binding.group_url && (
                <a
                  href={binding.group_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:text-blue-700"
                >
                  <ExternalLink size={14} />
                </a>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-gray-100">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleToggle}
                  disabled={toggling}
                  className={`flex items-center gap-1.5 text-sm transition-colors ${
                    binding.automation_enabled
                      ? 'text-green-600 hover:text-green-700'
                      : 'text-gray-400 hover:text-gray-500'
                  }`}
                >
                  {binding.automation_enabled ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                  {binding.automation_enabled ? '自动推送开启' : '自动推送关闭'}
                </button>
              </div>

              <div className="flex items-center gap-1">
                {entityType === 'project' && binding.automation_enabled && (
                  <button
                    onClick={handlePush}
                    disabled={pushing}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors disabled:opacity-50"
                    title="立即推送进展到飞书群"
                  >
                    {pushing ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
                    {pushing ? '推送中...' : '推送同步'}
                  </button>
                )}
                {entityType === 'iteration' && (
                  <button
                    onClick={handleSendStartNotice}
                    disabled={sendingNotice}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors disabled:opacity-50"
                    title="发送迭代启动通知到飞书群"
                  >
                    {sendingNotice ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
                    {sendingNotice ? '发送中...' : '发送通知'}
                  </button>
                )}
                <button
                  onClick={handleDelete}
                  className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                  title="解除绑定"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-2">
            <p className="text-sm text-gray-500 mb-3">未绑定飞书群</p>
            <button
              onClick={handleCreate}
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {creating ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Plus size={14} />
              )}
              {creating ? '创建中...' : '创建飞书群'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default FeishuBindingPanel;
