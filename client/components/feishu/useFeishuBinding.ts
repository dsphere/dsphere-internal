import { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';

interface BindingData {
  id: number;
  feishu_group_id: string;
  group_name: string;
  group_url: string | null;
  automation_enabled: boolean;
  created_at: string;
}

interface UseFeishuBindingOptions {
  entityType: 'project' | 'iteration';
  entityId: number | string;
  entityName: string;
  memberUserIds?: number[];
}

export function useFeishuBinding({ entityType, entityId, entityName, memberUserIds }: UseFeishuBindingOptions) {
  const { showNotification } = useNotification();
  const [binding, setBinding] = useState<BindingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [sendingNotice, setSendingNotice] = useState(false);
  const [sendingDeadline, setSendingDeadline] = useState(false);
  const [sendingStartCard, setSendingStartCard] = useState(false);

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

  const handleCreate = useCallback(async () => {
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
  }, [entityType, entityId, entityName, memberUserIds, showNotification, loadBinding]);

  const handlePush = useCallback(async () => {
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
      const msg = err?.response?.data?.message || err?.message || '推送失败';
      showNotification(msg, 'error');
    } finally {
      setPushing(false);
    }
  }, [binding, entityType, entityId, showNotification]);

  const handleSendStartNotice = useCallback(async () => {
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
  }, [binding, entityType, entityId, showNotification]);

  const handleSendDeadlineAlert = useCallback(async () => {
    if (entityType !== 'iteration') return;
    setSendingDeadline(true);
    try {
      const res = await api.sendFeishuIterationDeadlineAlert(entityId as string);
      if (res?.success === false) {
        showNotification(res.message || '发送失败', 'error');
        return;
      }
      showNotification(res?.message || '上线提醒已发送', 'success');
    } catch (err: any) {
      showNotification(err?.response?.data?.message || err?.message || '发送失败', 'error');
    } finally {
      setSendingDeadline(false);
    }
  }, [entityType, entityId, showNotification]);

  const handleSendStartCard = useCallback(async () => {
    if (!binding || entityType !== 'project') return;
    setSendingStartCard(true);
    try {
      const res = await api.sendFeishuProjectStartCard(entityId as number);
      if (res?.success === false) {
        showNotification(res.message || '发送失败', 'error');
        return;
      }
      showNotification('启动卡片已发送到飞书群', 'success');
    } catch (err: any) {
      showNotification(err?.message || '发送失败', 'error');
    } finally {
      setSendingStartCard(false);
    }
  }, [binding, entityType, entityId, showNotification]);

  const handleDelete = useCallback(async () => {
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
    } catch {
      showNotification('操作失败', 'error');
    }
  }, [binding, entityType, entityId, showNotification]);

  const handleToggle = useCallback(async () => {
    if (!binding) return;
    try {
      const newEnabled = !binding.automation_enabled;
      if (entityType === 'project') {
        await api.toggleFeishuProjectAutomation(entityId as number, newEnabled);
      } else {
        await api.toggleFeishuIterationAutomation(entityId as string, newEnabled);
      }
      setBinding(prev => prev ? { ...prev, automation_enabled: newEnabled } : prev);
      showNotification(newEnabled ? '自动化推送已开启' : '自动化推送已关闭', 'success');
    } catch {
      showNotification('操作失败', 'error');
    }
  }, [binding, entityType, entityId, showNotification]);

  return {
    binding,
    loading,
    creating,
    pushing,
    sendingNotice,
    sendingDeadline,
    sendingStartCard,
    handleCreate,
    handlePush,
    handleSendStartNotice,
    handleSendDeadlineAlert,
    handleSendStartCard,
    handleDelete,
    handleToggle,
  };
}
