import {
  mergeCapacityAdminEntitySections,
  partitionCapacityAdminEntityJson,
} from './capacityAssessmentAdminJsonPartition';

describe('capacityAssessmentAdminJsonPartition', () => {
  it('round-trips a templates row', () => {
    const row: Record<string, unknown> = {
      id: 1,
      code: 't1',
      name: 'T',
      description: null,
      is_default: false,
      is_enabled: true,
      condition_order: [1, 2],
      default_app_service_ids: [10],
      default_component_ids: [20],
    };
    const parts = partitionCapacityAdminEntityJson('templates', row);
    expect(parts.basic.code).toBe('t1');
    expect(parts.basic.condition_order).toEqual([1, 2]);
    expect(parts.base.default_app_service_ids).toEqual([10]);
    expect(parts.base.default_component_ids).toEqual([20]);
    expect(mergeCapacityAdminEntitySections(parts)).toEqual(row);
  });

  it('places unknown keys in advanced for app-services', () => {
    const row: Record<string, unknown> = {
      id: 1,
      code: 'svc',
      display_name: 'Svc',
      future_field: 99,
    };
    const parts = partitionCapacityAdminEntityJson('app-services', row);
    expect(parts.advanced.future_field).toBe(99);
    expect(parts.basic.code).toBe('svc');
  });

  it('maps app-services base and step columns', () => {
    const row: Record<string, unknown> = {
      id: 1,
      code: 'svc',
      display_name: 'Svc',
      base_cpu: 1,
      step_cpu: 0.5,
      round_up: true,
    };
    const parts = partitionCapacityAdminEntityJson('app-services', row);
    expect(parts.base.base_cpu).toBe(1);
    expect(parts.step.step_cpu).toBe(0.5);
    expect(parts.step.round_up).toBe(true);
  });
});
