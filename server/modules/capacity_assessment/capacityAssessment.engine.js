/**
 * @deprecated Use delivery-center module API (/delivery-center/capacity/*) instead.
 * 容量评估纯函数引擎（无 DB / 无 IO）。
 * 当前实现：POC 短路 + Nginx 阶梯（PRD §4.2 / §4.3.3）；非 POC 时 Nginx 行规格与阶梯可由调用方传入（来自 `cap_component_types` nginx）。
 *
 * @param {{ id: bigint|number, code: string, condition_order?: unknown }} template
 * @param {{ isPoc?: boolean, userCount?: number, choices?: Record<string, string> }} input
 * @param {object} [nginxProfile] — from DB `cap_component_types` code `nginx`; omitted ⇒ 内置默认 4C8G100G 与 8000/4000 阶梯。可含 `calcMode`: `step` | `payg`（`payg` 时输出说明行、不填虚假规格/台数）。
 * @returns {{ configVersion: number, resultVersion: number, groups: Array<{ id: string, title: string, rows: Array<Record<string, unknown>> }>, meta: Record<string, unknown> }}
 */
export function evaluateCapacity({ template, input, configVersion = 1, nginxProfile = null }) {
  const templateCode = template?.code || 'unknown';

  if (input?.isPoc === true) {
    return {
      configVersion,
      resultVersion: configVersion,
      groups: [
        {
          id: 'poc',
          title: 'POC 标准配置',
          rows: [
            {
              role: 'POC 服务器',
              cpuCores: 8,
              memoryGb: 32,
              storageGb: 500,
              serverCount: 1,
              note: 'PRD §4.2',
              calcMode: 'fixed',
            },
          ],
        },
      ],
      meta: {
        templateCode,
        isPoc: true,
        engine: 'capacityAssessment.engine@v1',
      },
    };
  }

  const userCount = Number(input?.userCount);
  if (!Number.isFinite(userCount) || userCount < 1 || !Number.isInteger(userCount)) {
    const err = new Error('Invalid userCount');
    err.code = 'CAP_INPUT_USER_COUNT';
    err.statusCode = 400;
    throw err;
  }

  const ladder = nginxProfile?.ladder ?? { thresholdUsers: 8000, stepUsers: 4000 };
  const cpuCores = nginxProfile?.cpuCores ?? 4;
  const memoryGb = nginxProfile?.memoryGb ?? 8;
  const storageGb = nginxProfile?.storageGb ?? 100;
  const roleLabel = nginxProfile?.roleLabel ?? 'Nginx';
  const calcMode = String(nginxProfile?.calcMode ?? 'step').trim() || 'step';

  if (calcMode === 'payg') {
    return {
      configVersion,
      resultVersion: configVersion,
      groups: [
        {
          id: 'nginx',
          title: 'Nginx',
          rows: [
            {
              role: roleLabel,
              cpuCores: null,
              memoryGb: null,
              storageGb: null,
              serverCount: null,
              note: '按量计费：不预规划固定容量（见 PRD）',
              calcMode: 'payg',
              payg: true,
            },
          ],
        },
      ],
      meta: {
        templateCode,
        isPoc: false,
        userCount,
        engine: 'capacityAssessment.engine@v1',
        nginxProfileSource: nginxProfile ? 'database' : 'default',
      },
    };
  }

  const nginxCount = computeNginxServerCount(userCount, ladder);

  return {
    configVersion,
    resultVersion: configVersion,
    groups: [
      {
        id: 'nginx',
        title: 'Nginx',
        rows: [
          {
            role: roleLabel,
            cpuCores,
            memoryGb,
            storageGb,
            serverCount: nginxCount,
            note: nginxProfile
              ? 'PRD §4.3.3（规格与阶梯来自 cap_component_types nginx）'
              : 'PRD §4.3.3（当前引擎为最小可用实现）',
            calcMode: 'step',
            payg: false,
          },
        ],
      },
    ],
    meta: {
      templateCode,
      isPoc: false,
      userCount,
      engine: 'capacityAssessment.engine@v1',
      nginxProfileSource: nginxProfile ? 'database' : 'default',
    },
  };
}

/**
 * PRD §4.3.3 默认：≤thresholdUsers 为 1 台；之后每 stepUsers 人增一台。
 * @param {{ thresholdUsers?: number, stepUsers?: number }} [ladder]
 */
export function computeNginxServerCount(userCount, ladder = { thresholdUsers: 8000, stepUsers: 4000 }) {
  const thresholdUsers = ladder?.thresholdUsers ?? 8000;
  const stepUsers = ladder?.stepUsers ?? 4000;
  const u = Math.floor(Number(userCount));
  if (u <= thresholdUsers) return 1;
  return 1 + Math.ceil((u - thresholdUsers) / stepUsers);
}
