/**
 * Default rows for the Deployment → Capacity tab **manual worksheet** only.
 * No client-side capacity math: users fill reference inputs and manual estimate fields,
 * or use `/capacity-assessment` for engine-backed DTO results.
 */
export type CapacityRowConfig = {
  key: string;
  name: string;
  perThousandCpu: string;
  safeWaterline: string;
  users: string;
  count: string;
  manualEstimatedCores?: string;
  manualFinalConfig?: string;
  diskCapacity?: string;
};

export const defaultCapacityRows: CapacityRowConfig[] = [
  {
    key: 'app',
    name: 'app',
    perThousandCpu: '',
    safeWaterline: '',
    users: '',
    count: '1',
    manualEstimatedCores: '',
    manualFinalConfig: '',
    diskCapacity: '',
  },
  {
    key: 'middleware',
    name: 'middleware',
    perThousandCpu: '',
    safeWaterline: '',
    users: '',
    count: '1',
    manualEstimatedCores: '',
    manualFinalConfig: '',
    diskCapacity: '',
  },
  {
    key: 'object',
    name: 'object',
    perThousandCpu: '',
    safeWaterline: '',
    users: '',
    count: '1',
    manualEstimatedCores: '',
    manualFinalConfig: '',
    diskCapacity: '',
  },
  {
    key: 'nginx',
    name: 'nginx',
    perThousandCpu: '',
    safeWaterline: '',
    users: '',
    count: '1',
    manualEstimatedCores: '',
    manualFinalConfig: '',
    diskCapacity: '',
  },
];
