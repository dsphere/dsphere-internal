import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../../../services/api';
import { getAuthHeaders } from '../../../utils/auth';
import { canSeeNavUi } from '../../../utils/accessControl';
import { UI_NAV } from '../../../constants/permissions';
import { Order } from '../../../types';
import { REFRESH_APPROVAL_CENTER_PENDING_COUNT } from '../../../utils/layoutEvents';

interface UseMainLayoutPollingParams {
  user: any;
  orders: Order[];
}

export function useMainLayoutPolling({ user, orders }: UseMainLayoutPollingParams) {
  const location = useLocation();
  const [unfinishedInterviewsCount, setUnfinishedInterviewsCount] = useState(0);
  const [dunCount, setDunCount] = useState(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [pendingTaskCount, setPendingTaskCount] = useState(0);
  const [approvalCenterPendingCount, setApprovalCenterPendingCount] = useState(0);
  const latestUnreadNotificationIdRef = useRef<string | null>(null);
  const hasBootstrappedUnreadRef = useRef(false);
  const refreshPendingTaskCount = useCallback(async () => {
    const tenantId = user?.tenantId
      ?? user?.tenant_id
      ?? user?.tenant?.id
      ?? user?.tenant?.tenantId
      ?? null;
    if (!user?.id || !tenantId) {
      setPendingTaskCount(0);
      return;
    }
    try {
      const count = await api.getTodoCount({ assignedTo: String(user.id), status: 'Pending' });
      setPendingTaskCount(count);
    } catch {
      setPendingTaskCount(0);
    }
  }, [user?.id, user?.tenantId, user?.tenant_id, user?.tenant?.id, user?.tenant?.tenantId]);

  useEffect(() => {
    if (!orders) return;
    let count = 0;
    orders.forEach((order: Order) => {
      const schedule = order.paymentSchedule || [];
      const received = order.receivedPayment || 0;

      if (schedule.length > 0) {
        const sortedSchedule = [...schedule].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        let runningTotal = 0;
        sortedSchedule.forEach(item => {
          const itemStart = runningTotal;
          const itemEnd = runningTotal + item.amount;
          runningTotal += item.amount;

          if (received < itemEnd) {
            const paidForThisItem = Math.max(0, received - itemStart);
            const outstanding = item.amount - paidForThisItem;
            if (outstanding > 0.01) count++;
          }
        });
      } else {
        const outstanding = order.totalPrice - received;
        if (outstanding > 0.01) count++;
      }
    });
    setDunCount(count);
  }, [orders]);

  useEffect(() => {
    refreshPendingTaskCount();
  }, [refreshPendingTaskCount]);

  const refreshApprovalCenterPendingCount = useCallback(async () => {
    if (!user || !canSeeNavUi(user, UI_NAV.APPROVAL_CENTER)) {
      setApprovalCenterPendingCount(0);
      return;
    }
    try {
      const data = await api.common.getApprovalCenterTasksCount();
      const n = data?.count;
      setApprovalCenterPendingCount(typeof n === 'number' && Number.isFinite(n) ? n : 0);
    } catch {
      setApprovalCenterPendingCount(0);
    }
  }, [user]);

  useEffect(() => {
    void refreshApprovalCenterPendingCount();
  }, [refreshApprovalCenterPendingCount]);

  useEffect(() => {
    const handler = () => {
      void refreshApprovalCenterPendingCount();
    };
    window.addEventListener(REFRESH_APPROVAL_CENTER_PENDING_COUNT, handler);
    return () => window.removeEventListener(REFRESH_APPROVAL_CENTER_PENDING_COUNT, handler);
  }, [refreshApprovalCenterPendingCount]);

  useEffect(() => {
    const onRecruitmentRoute = location.pathname.startsWith('/recruitment');
    if (!user || !onRecruitmentRoute) {
      setUnfinishedInterviewsCount(0);
      return;
    }
    const fetchUnfinishedInterviewsCount = async () => {
      try {
        const response = await fetch('/api/recruitment/my-interviews', {
          headers: getAuthHeaders()
        });
        if (response.ok) {
          const interviews = await response.json();
          const count = Array.isArray(interviews)
            ? interviews.filter((interview: any) => !interview.rating && !interview.result).length
            : 0;
          setUnfinishedInterviewsCount(count);
        }
      } catch (e) {
        console.error(e);
      }
    };
    fetchUnfinishedInterviewsCount();
    const interval = setInterval(fetchUnfinishedInterviewsCount, 30000);
    return () => clearInterval(interval);
  }, [!!user, location.pathname]);

  useEffect(() => {
    if (!user) return;
    const fetchUnreadCount = async () => {
      try {
        const { count, latestUnread } = await api.getUnreadNotificationSummary();
        setUnreadNotificationCount(count);

        const newestId = latestUnread?.id != null ? String(latestUnread.id) : null;
        if (!hasBootstrappedUnreadRef.current) {
          hasBootstrappedUnreadRef.current = true;
          latestUnreadNotificationIdRef.current = newestId;
          return;
        }

        if (newestId && newestId !== latestUnreadNotificationIdRef.current) {
          latestUnreadNotificationIdRef.current = newestId;
          const title = String(latestUnread?.title || '').trim();
          const message = String(latestUnread?.message || '').trim();
          const display = title && message ? `${title}: ${message}` : (title || message || '');
          if (display) {
            window.dispatchEvent(new CustomEvent('show-notification', {
              detail: { message: display, type: 'info', duration: 6000 }
            }));
          }
        }
      } catch (e) {
        console.error(e);
      }
    };
    fetchUnreadCount();
  }, [!!user]);

  return {
    unfinishedInterviewsCount,
    unreadNotificationCount,
    setUnreadNotificationCount,
    pendingTaskCount,
    approvalCenterPendingCount,
    refreshPendingTaskCount,
    refreshApprovalCenterPendingCount,
    dunCount,
  };
}
