import { describe, expect, test } from '@jest/globals';
import { computeNginxServerCount, evaluateCapacity } from '../../modules/capacity_assessment/capacityAssessment.engine.js';

describe('capacityAssessment.engine', () => {
  test('computeNginxServerCount matches PRD §4.3.3', () => {
    const ladder = { thresholdUsers: 8000, stepUsers: 4000 };
    expect(computeNginxServerCount(8000, ladder)).toBe(1);
    expect(computeNginxServerCount(8001, ladder)).toBe(2);
    expect(computeNginxServerCount(12000, ladder)).toBe(2);
    expect(computeNginxServerCount(12001, ladder)).toBe(3);
    expect(computeNginxServerCount(8000)).toBe(1);
  });

  test('POC returns fixed row', () => {
    const r = evaluateCapacity({
      template: { id: 1, code: 'private_standard' },
      input: { isPoc: true },
      configVersion: 42,
    });
    expect(r.meta.isPoc).toBe(true);
    expect(r.groups[0].rows[0].cpuCores).toBe(8);
    expect(r.configVersion).toBe(42);
  });

  test('non-POC requires valid userCount', () => {
    expect(() =>
      evaluateCapacity({
        template: { id: 1, code: 'private_standard' },
        input: { isPoc: false, userCount: 0 },
        configVersion: 1,
      })
    ).toThrow();
  });

  test('non-POC returns nginx group', () => {
    const r = evaluateCapacity({
      template: { id: 1, code: 'private_standard' },
      input: { isPoc: false, userCount: 5000 },
      configVersion: 1,
    });
    expect(r.groups[0].id).toBe('nginx');
    expect(r.groups[0].rows[0].serverCount).toBe(1);
    expect(r.meta.nginxProfileSource).toBe('default');
  });

  test('non-POC uses nginxProfile from DB shape', () => {
    const r = evaluateCapacity({
      template: { id: 1, code: 't' },
      input: { isPoc: false, userCount: 10000 },
      configVersion: 1,
      nginxProfile: {
        roleLabel: '负载均衡',
        cpuCores: 8,
        memoryGb: 16,
        storageGb: 200,
        ladder: { thresholdUsers: 8000, stepUsers: 4000 },
        calcMode: 'step',
      },
    });
    expect(r.groups[0].rows[0].role).toBe('负载均衡');
    expect(r.groups[0].rows[0].cpuCores).toBe(8);
    expect(r.groups[0].rows[0].serverCount).toBe(2);
    expect(r.groups[0].rows[0].payg).toBe(false);
    expect(r.meta.nginxProfileSource).toBe('database');
  });

  test('non-POC nginx calcMode payg returns explanatory row without fake counts', () => {
    const r = evaluateCapacity({
      template: { id: 1, code: 't' },
      input: { isPoc: false, userCount: 5000 },
      configVersion: 1,
      nginxProfile: {
        roleLabel: '负载均衡',
        calcMode: 'payg',
        cpuCores: 4,
        memoryGb: 8,
        storageGb: 100,
        ladder: { thresholdUsers: 8000, stepUsers: 4000 },
      },
    });
    expect(r.groups[0].rows[0].payg).toBe(true);
    expect(r.groups[0].rows[0].calcMode).toBe('payg');
    expect(r.groups[0].rows[0].serverCount).toBeNull();
    expect(r.groups[0].rows[0].cpuCores).toBeNull();
    expect(r.meta.userCount).toBe(5000);
  });

  test('non-POC with userCount 1 returns single server', () => {
    const r = evaluateCapacity({
      template: { id: 1, code: 'private_standard' },
      input: { isPoc: false, userCount: 1 },
      configVersion: 1,
    });
    expect(r.groups[0].rows[0].serverCount).toBe(1);
    expect(r.meta.userCount).toBe(1);
  });

  test('handles missing nginxProfile ladder gracefully', () => {
    const r = evaluateCapacity({
      template: { id: 1, code: 'private_standard' },
      input: { isPoc: false, userCount: 1000 },
      configVersion: 1,
      nginxProfile: { roleLabel: 'test', cpuCores: 4, memoryGb: 8, storageGb: 100 },
    });
    expect(r.groups).toBeDefined();
  });

  test('non-POC without calcMode uses step default', () => {
    // nginxProfile without calcMode - hits the ?? 'step' branch
    const r = evaluateCapacity({
      template: { id: 1, code: 'private_standard' },
      input: { isPoc: false, userCount: 5000 },
      configVersion: 1,
      nginxProfile: { roleLabel: 'LB', cpuCores: 4, memoryGb: 8, storageGb: 100 },
    });
    expect(r.groups[0].rows[0].calcMode).toBe('step');
  });

  test('POC template with missing code uses unknown', () => {
    // template?.code is undefined, hits the || 'unknown' branch
    const r = evaluateCapacity({
      template: { id: 1 },
      input: { isPoc: true },
      configVersion: 1,
    });
    expect(r.meta.templateCode).toBe('unknown');
  });

  test('non-POC with large userCount computes multiple servers', () => {
    // Test at boundary: thresholdUsers=8000, stepUsers=4000
    // 8000 -> 1, 8001 -> 2, 12000 -> 2, 12001 -> 3
    expect(computeNginxServerCount(8000, { thresholdUsers: 8000, stepUsers: 4000 })).toBe(1);
    expect(computeNginxServerCount(8001, { thresholdUsers: 8000, stepUsers: 4000 })).toBe(2);
    expect(computeNginxServerCount(12000, { thresholdUsers: 8000, stepUsers: 4000 })).toBe(2);
    expect(computeNginxServerCount(12001, { thresholdUsers: 8000, stepUsers: 4000 })).toBe(3);
  });
});
