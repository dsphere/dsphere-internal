export const STAGE_ORDER = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'] as const;

export const STAGE_COLORS: Record<string, string> = {
  pre_poc: 'bg-gray-100 text-gray-600',
  poc: 'bg-blue-100 text-blue-700',
  pre_prod: 'bg-orange-100 text-orange-700',
  prod: 'bg-green-100 text-green-700',
  maintenance: 'bg-purple-100 text-purple-700'
};

export const STAGE_LABELS: Record<string, string> = {
  pre_poc: 'Pre-POC',
  poc: 'POC',
  pre_prod: 'Pre-Production',
  prod: 'Production',
  maintenance: 'Maintenance'
};

export const STAGE_INDEX: Record<string, number> = {
  pre_poc: 0,
  poc: 1,
  pre_prod: 2,
  prod: 3,
  maintenance: 4
};

export const STAGE_ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'md'];
