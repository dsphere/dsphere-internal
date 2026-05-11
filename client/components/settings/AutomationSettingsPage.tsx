import React from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';

/**
 * Legacy `/settings/automation` → 系统配置 → 飞书集成 → 自动化设置（抽屉）。
 * 旧链接 `?panel=access` 仍指向审计日志。
 */
interface AutomationSettingsPageProps {
  className?: string;
}

export default function AutomationSettingsPage({ className }: AutomationSettingsPageProps) {
  const [searchParams] = useSearchParams();

  if (searchParams.get('panel') === 'access') {
    return <Navigate to="/audit?tab=access-permission" replace />;
  }

  const tab = searchParams.get('tab');
  const qs = new URLSearchParams();
  qs.set('openAutomation', '1');
  if (tab) qs.set('autoTab', tab);
  return <Navigate to={`/tickets?${qs.toString()}`} className={className} replace />;
}
