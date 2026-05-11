export interface ServiceImage {
  id: number;
  service_name: string;
  image_tag: string;
  source_branch: string | null;
  environments: string[] | null;
  registry_url: string | null;
  description: string | null;
  created_by: number | null;
  created_by_name: string | null;
  created_by_avatar: string | null;
  created_at: string;
  updated_at: string;
}

export const SERVICE_NAME_OPTIONS = [
  { value: 'Gateway Service', labelKey: 'deliveryAssets.images.serviceName.gateway' },
  { value: 'Backend Core Service', labelKey: 'deliveryAssets.images.serviceName.backend' },
] as const;

export const ENV_OPTIONS = [
  { value: 'Development', labelKey: 'deliveryAssets.images.env.development' },
  { value: 'Testing', labelKey: 'deliveryAssets.images.env.testing' },
  { value: 'Staging', labelKey: 'deliveryAssets.images.env.staging' },
  { value: 'Production', labelKey: 'deliveryAssets.images.env.production' },
] as const;
