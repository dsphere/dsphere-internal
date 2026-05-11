import { jest } from '@jest/globals';

const mockPrisma = {
  system_settings: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
  },
  tenant_aliyun_balance_settings: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
  },
  cloud_credentials: {
    findFirst: jest.fn(),
  },
  customers: {
    findUnique: jest.fn(),
  },
  users: {
    findMany: jest.fn(),
  },
};

const mockLogAction = jest.fn();
const mockSendEmail = jest.fn();
const mockGetAliyunPackages = jest.fn();
const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

jest.unstable_mockModule('../../utils/logger.js', () => ({
  createLogger: () => mockLogger,
}));


jest.unstable_mockModule('../../modules/audit/audit.service.js', () => ({
  logAction: mockLogAction,
}));

jest.unstable_mockModule('../../emailService.js', () => ({
  sendEmail: mockSendEmail,
}));

jest.unstable_mockModule('./aliyunBilling.service.js', () => ({
  getAliyunPackages: mockGetAliyunPackages,
}));

const {
  getAliyunBalanceAlertConfig,
  saveAliyunBalanceAlertConfig,
  runAliyunBalanceAlertCheck,
  shouldRunAliyunBalanceAlertAt,
  ALIYUN_BALANCE_ALERT_RULES_KEY,
  ALIYUN_BALANCE_ALERT_STATE_KEY,
  ALIYUN_BALANCE_ALERT_SCHEDULE_KEY,
} = await import('./aliyunBalanceAlert.service.js');

describe('aliyunBalanceAlert.service', () => {
  const getSelectKey = (arg) => {
    const s = arg?.select;
    if (!s) return null;
    return Object.keys(s)[0] ?? null;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.tenant_aliyun_balance_settings.findUnique.mockImplementation(async (arg) => {
      const settingKey = getSelectKey(arg);
      if (settingKey === ALIYUN_BALANCE_ALERT_RULES_KEY) {
        return null;
      }
      if (settingKey === ALIYUN_BALANCE_ALERT_STATE_KEY) {
        return null;
      }
      return null;
    });
    mockPrisma.cloud_credentials.findFirst.mockResolvedValue({
      id: 10,
      access_key_id: 'ak-test',
      region: 'cn-hangzhou',
      remark: '测试凭证',
    });
    mockPrisma.customers.findUnique.mockResolvedValue({
      company_name: '测试客户',
      short_name: '测试客户',
    });
    mockPrisma.users.findMany.mockResolvedValue([
      { id: 2, name: 'Alice', email: 'alice@example.com' },
    ]);
    mockPrisma.tenant_aliyun_balance_settings.upsert.mockResolvedValue({});
    mockGetAliyunPackages.mockResolvedValue({
      Data: {
        Packages: [
          {
            CommodityCode: 'dmbag',
            RemainingAmount: '80',
            TotalAmount: '200',
            InstanceId: 'pkg-1',
            Name: '邮件资源包A',
            Status: 'Available',
          },
          {
            CommodityCode: 'dmbag',
            RemainingAmount: '10',
            TotalAmount: '200',
            InstanceId: 'pkg-2',
            Name: '邮件资源包B',
            Status: 'Available',
          },
        ],
      },
    });
  });

  test('getAliyunBalanceAlertConfig returns empty config when no saved data', async () => {
    const result = await getAliyunBalanceAlertConfig('1', '10');

    expect(result).toEqual({
      customerId: '1',
      credentialId: '10',
      recipientUserIds: [],
      rules: [],
    });
  });

  test('saveAliyunBalanceAlertConfig stores normalized config and cleans state', async () => {
    mockPrisma.tenant_aliyun_balance_settings.findUnique.mockImplementation(async (arg) => {
      const settingKey = getSelectKey(arg);
      if (settingKey === ALIYUN_BALANCE_ALERT_RULES_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_RULES_KEY]: JSON.stringify([
            {
              customerId: '1',
              credentialId: '10',
              recipientUserIds: ['2'],
              rules: [{ commodityCode: 'oldbag', threshold: 20 }],
            },
          ]),
        };
      }
      if (settingKey === ALIYUN_BALANCE_ALERT_STATE_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_STATE_KEY]: JSON.stringify({
            '1::10::oldbag': { status: 'below' },
            '1::10::dmbag': { status: 'below' },
          }),
        };
      }
      return null;
    });

    const result = await saveAliyunBalanceAlertConfig(
      '1',
      '10',
      {
        recipientUserIds: ['2', '2'],
        rules: [{ commodityCode: 'dmbag', threshold: 100 }],
      },
      '99',
      'Tester'
    );

    expect(result.recipientUserIds).toEqual(['2']);
    expect(result.rules).toEqual([{ commodityCode: 'dmbag', threshold: 100 }]);
    expect(mockLogAction).toHaveBeenCalledWith(
      '99',
      'Tester',
      'UPDATE',
      'AliyunBalanceAlert',
      '1:10',
      'Updated Aliyun balance alert configuration'
    );
    expect(mockPrisma.tenant_aliyun_balance_settings.upsert).toHaveBeenCalledTimes(2);
  });

  test('runAliyunBalanceAlertCheck sends email only when crossing threshold', async () => {
    mockPrisma.tenant_aliyun_balance_settings.findUnique.mockImplementation(async (arg) => {
      const settingKey = getSelectKey(arg);
      if (settingKey === ALIYUN_BALANCE_ALERT_RULES_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_RULES_KEY]: JSON.stringify([
            {
              customerId: '1',
              credentialId: '10',
              recipientUserIds: ['2'],
              rules: [{ commodityCode: 'dmbag', threshold: 100 }],
            },
          ]),
        };
      }
      if (settingKey === ALIYUN_BALANCE_ALERT_STATE_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_STATE_KEY]: JSON.stringify({
            '1::10::dmbag': { status: 'above' },
          }),
        };
      }
      return null;
    });

    const result = await runAliyunBalanceAlertCheck();

    expect(result).toEqual({ checked: 1, notified: 1 });
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    expect(mockSendEmail).toHaveBeenCalledWith(
      'alice@example.com',
      expect.stringContaining('dmbag'),
      expect.stringContaining('当前聚合剩余量')
    );
    expect(mockPrisma.tenant_aliyun_balance_settings.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenant_id: 'test-tenant' },
    }));
  });

  test('runAliyunBalanceAlertCheck does not resend when already below threshold', async () => {
    mockPrisma.tenant_aliyun_balance_settings.findUnique.mockImplementation(async (arg) => {
      const settingKey = getSelectKey(arg);
      if (settingKey === ALIYUN_BALANCE_ALERT_RULES_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_RULES_KEY]: JSON.stringify([
            {
              customerId: '1',
              credentialId: '10',
              recipientUserIds: ['2'],
              rules: [{ commodityCode: 'dmbag', threshold: 100 }],
            },
          ]),
        };
      }
      if (settingKey === ALIYUN_BALANCE_ALERT_STATE_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_STATE_KEY]: JSON.stringify({
            '1::10::dmbag': { status: 'below' },
          }),
        };
      }
      return null;
    });

    const result = await runAliyunBalanceAlertCheck();

    expect(result).toEqual({ checked: 1, notified: 0 });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  test('shouldRunAliyunBalanceAlertAt respects hourly and daily schedule config', async () => {
    mockPrisma.tenant_aliyun_balance_settings.findUnique.mockImplementation(async (arg) => {
      if (getSelectKey(arg) === ALIYUN_BALANCE_ALERT_SCHEDULE_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_SCHEDULE_KEY]: JSON.stringify({
            enabled: true,
            mode: 'daily',
            hour: 9,
            minute: 30,
          }),
        };
      }
      return null;
    });

    await expect(shouldRunAliyunBalanceAlertAt(new Date('2026-03-16T09:30:00'))).resolves.toEqual({
      shouldRun: true,
      schedule: {
        enabled: true,
        mode: 'daily',
        hour: 9,
        minute: 30,
        intervalMinutes: 10,
      },
    });

    await expect(shouldRunAliyunBalanceAlertAt(new Date('2026-03-16T10:30:00'))).resolves.toEqual({
      shouldRun: false,
      schedule: {
        enabled: true,
        mode: 'daily',
        hour: 9,
        minute: 30,
        intervalMinutes: 10,
      },
    });
  });

  test('shouldRunAliyunBalanceAlertAt respects interval schedule config', async () => {
    mockPrisma.tenant_aliyun_balance_settings.findUnique.mockImplementation(async (arg) => {
      if (getSelectKey(arg) === ALIYUN_BALANCE_ALERT_SCHEDULE_KEY) {
        return {
          [ALIYUN_BALANCE_ALERT_SCHEDULE_KEY]: JSON.stringify({
            enabled: true,
            mode: 'interval',
            intervalMinutes: 10,
            minute: 0,
          }),
        };
      }
      return null;
    });

    await expect(shouldRunAliyunBalanceAlertAt(new Date('2026-03-16T10:20:00'))).resolves.toEqual({
      shouldRun: true,
      schedule: {
        enabled: true,
        mode: 'interval',
        hour: 9,
        minute: 0,
        intervalMinutes: 10,
      },
    });

    await expect(shouldRunAliyunBalanceAlertAt(new Date('2026-03-16T10:21:00'))).resolves.toEqual({
      shouldRun: false,
      schedule: {
        enabled: true,
        mode: 'interval',
        hour: 9,
        minute: 0,
        intervalMinutes: 10,
      },
    });
  });
});
