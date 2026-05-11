import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminAiModelsProps {
  className?: string;
}

export default function AdminAiModels({ className }: AdminAiModelsProps) {
  void mountOpAdminApp({ activeTab: 'ai-models' });
  return <div className={className} data-admin-tab="ai-models" />;
}
