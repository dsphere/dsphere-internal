/**
 * 迭代重构 Mock 数据（仅用于前端开发/测试，不写入数据库）
 *
 * 覆盖链路：迭代列表页 → 迭代详情页（含工作项列表）→ 新建/编辑表单
 *
 * ====== 使用方法 ======
 *
 * 步骤 1: 在 ProductRoadmapList.tsx 的 loadIterationsData 中注入 mock
 *
 *   import { mockIterations, mockIterationProductLines, mockIterationCustomerDirectory } from '../../mocks/iterationMockData';
 *
 *   // 替换 loadIterationsData 中的 Promise.all 三行为:
 *   const allIterations = mockIterations;
 *   const productLines = mockIterationProductLines;
 *   const fetchedCustomers = mockIterationCustomerDirectory;
 *
 * 步骤 2: 在 IterationDetail.tsx 的 loadDetail 中注入 mock
 *
 *   import { mockIterations, mockIterationProductLines, mockIterationRequirements, mockIterationRDTasks } from '../../mocks/iterationMockData';
 *
 *   // 替换 loadDetail 中的 API 调用为:
 *   const iter = mockIterations.find(i => i.id === iterationId) || mockIterations[0];
 *   const lines = mockIterationProductLines;
 *   // 替换 requirements 加载:
 *   const reqIds = Array.isArray(iter.requirementIds) ? iter.requirementIds : [];
 *   requirements = mockIterationRequirements.filter(r => reqIds.includes(r.id));
 *   // 替换 directTasks 加载:
 *   directTasks = mockIterationRDTasks.filter(t => t.iterationId === iterationId);
 *
 * ====== 数据覆盖 ======
 *
 * - 6 条迭代 (NotStarted / InProgress / Paused / Completed / Closed / InProgress)
 * - 4 条产品线
 * - 8 条需求 (Pending / In Progress / Completed / Cancelled)
 * - 12 条研发任务 (6 个 Product Demand + 6 个 Issue)
 * - 5 个客户
 * - 6 个成员
 */

import type { ProductIteration, RDTask } from '../types';

// ──────────────────────────────────────────
// 产品线
// ──────────────────────────────────────────
export const mockIterationProductLines = [
    { id: 'pl-1', name: '核心平台', logo_url: null },
    { id: 'pl-2', name: '数据分析套件', logo_url: null },
    { id: 'pl-3', name: '移动端应用', logo_url: null },
    { id: 'pl-4', name: 'API 网关', logo_url: null },
];

// ──────────────────────────────────────────
// 客户目录 (CustomerDirectory 格式)
// ──────────────────────────────────────────
export const mockIterationCustomerDirectory = [
    { id: 'cust-1', shortName: 'Acme', companyName: 'Acme 科技有限公司', logo: null },
    { id: 'cust-2', shortName: 'Globex', companyName: 'Globex 集团', logo: null },
    { id: 'cust-3', shortName: '星辰科技', companyName: '星辰科技股份有限公司', logo: null },
    { id: 'cust-4', shortName: '未来智能', companyName: '未来智能技术有限公司', logo: null },
    { id: 'cust-5', shortName: '蓝天网络', companyName: '蓝天网络科技', logo: null },
];

// ──────────────────────────────────────────
// 迭代列表 (ProductIteration)
// ──────────────────────────────────────────
export const mockIterations: ProductIteration[] = [
    {
        id: 'iter-1',
        name: 'Iteration - Sprint 2026-Q1',
        productLineIds: ['pl-1', 'pl-2'],
        requirementIds: ['req-m01', 'req-m02', 'req-m03'],
        priority: 'High',
        status: 'InProgress',
        customerRequirements: '<p>完成核心平台认证重构和数据仪表盘 V1 交付。</p>',
        customerIds: ['cust-1', 'cust-3'],
        customerNames: ['Acme 科技有限公司', '星辰科技股份有限公司'],
        startDate: '2026-01-01',
        endDate: '2026-03-31',
        memberIds: ['mem-1', 'mem-2', 'mem-3'],
        memberNames: ['张明', '王芳', '李娜'],
        goalDescription: '<p>完成 OAuth2.0 认证接入和数据分析仪表盘的首版交付，达到生产可用状态。</p>',
    },
    {
        id: 'iter-2',
        name: 'Iteration - Sprint 2026-Q2',
        productLineIds: ['pl-3'],
        requirementIds: ['req-m04', 'req-m05'],
        priority: 'Medium',
        status: 'NotStarted',
        customerRequirements: '<p>移动端 App 离线模式与推送通知功能。</p>',
        customerIds: ['cust-2'],
        customerNames: ['Globex 集团'],
        startDate: '2026-04-01',
        endDate: '2026-06-30',
        memberIds: ['mem-4', 'mem-5'],
        memberNames: ['陈伟', '刘洋'],
        goalDescription: '<p>上线移动端 App 2.0，支持完整的离线浏览和推送通知系统。</p>',
    },
    {
        id: 'iter-3',
        name: 'Iteration - API 网关安全加固',
        productLineIds: ['pl-4'],
        requirementIds: ['req-m06'],
        priority: 'Critical',
        status: 'InProgress',
        customerRequirements: '<p>API 网关需要通过等保三级安全评测。</p>',
        customerIds: ['cust-4', 'cust-5'],
        customerNames: ['未来智能技术有限公司', '蓝天网络科技'],
        startDate: '2026-02-15',
        endDate: '2026-04-15',
        memberIds: ['mem-1', 'mem-6'],
        memberNames: ['张明', '周磊'],
        goalDescription: '<p>完成 API 网关的安全漏洞修复、限流策略优化和等保三级认证准备。</p>',
    },
    {
        id: 'iter-4',
        name: 'Iteration - 数据平台优化',
        productLineIds: ['pl-2'],
        requirementIds: ['req-m07'],
        priority: 'Medium',
        status: 'Completed',
        customerRequirements: '',
        customerIds: ['cust-1'],
        customerNames: ['Acme 科技有限公司'],
        startDate: '2025-10-01',
        endDate: '2025-12-31',
        memberIds: ['mem-2', 'mem-3'],
        memberNames: ['王芳', '李娜'],
        goalDescription: '<p>数据查询性能提升 50%，新增报表导出模块。</p>',
    },
    {
        id: 'iter-5',
        name: 'Iteration - 移动端 V1 收尾',
        productLineIds: ['pl-3'],
        requirementIds: [],
        priority: 'Low',
        status: 'Closed',
        customerRequirements: '',
        customerIds: [],
        customerNames: [],
        startDate: '2025-07-01',
        endDate: '2025-09-30',
        memberIds: ['mem-4'],
        memberNames: ['陈伟'],
        goalDescription: '<p>移动端 1.0 版本稳定性修复和性能优化。</p>',
    },
    {
        id: 'iter-6',
        name: 'Iteration - 全平台 UI 统一',
        productLineIds: ['pl-1', 'pl-3'],
        requirementIds: ['req-m08'],
        priority: 'High',
        status: 'Paused',
        customerRequirements: '<p>客户反馈 PC 端和移动端 UI 风格不一致，影响品牌印象。</p>',
        customerIds: ['cust-2', 'cust-3'],
        customerNames: ['Globex 集团', '星辰科技股份有限公司'],
        startDate: '2026-03-01',
        endDate: '2026-05-31',
        memberIds: ['mem-5', 'mem-6'],
        memberNames: ['刘洋', '周磊'],
        goalDescription: '<p>统一设计语言，PC 端与移动端共享组件库，完成品牌视觉升级。</p>',
    },
];

// ──────────────────────────────────────────
// 需求 (ProductRequirement 格式)
// ──────────────────────────────────────────
export const mockIterationRequirements = [
    {
        id: 'req-m01',
        title: '用户登录认证重构 (OAuth2.0 + SAML)',
        description: '<p>重构现有的登录认证流程，支持 OAuth2.0 和 SAML 协议。</p>',
        priority: 'Critical',
        status: 'In Progress',
        source: 'Internal',
        expectedDeliveryDate: '2026-03-15',
        productManagerName: '李娜',
        productManagerAvatarUrl: null,
        customerIds: ['cust-1', 'cust-3'],
        customerNames: ['Acme 科技', '星辰科技'],
        productLineIds: ['pl-1'],
        iterationIds: ['iter-1'],
    },
    {
        id: 'req-m02',
        title: '数据仪表盘可视化 V1',
        description: '<p>构建交互式数据仪表盘，支持拖拽布局和实时刷新。</p>',
        priority: 'High',
        status: 'Pending',
        source: 'Sales Project',
        expectedDeliveryDate: '2026-03-31',
        productManagerName: '赵强',
        productManagerAvatarUrl: null,
        customerIds: ['cust-1'],
        customerNames: ['Acme 科技'],
        productLineIds: ['pl-2'],
        iterationIds: ['iter-1'],
    },
    {
        id: 'req-m03',
        title: '多租户数据隔离方案',
        description: '<p>实现租户级别的数据隔离，支持行级安全策略。</p>',
        priority: 'High',
        status: 'In Progress',
        source: 'Internal',
        expectedDeliveryDate: '2026-03-20',
        productManagerName: '李娜',
        productManagerAvatarUrl: null,
        customerIds: ['cust-3'],
        customerNames: ['星辰科技'],
        productLineIds: ['pl-1'],
        iterationIds: ['iter-1'],
    },
    {
        id: 'req-m04',
        title: '移动端离线浏览功能',
        description: '<p>App 在断网时仍可浏览已缓存的数据和页面。</p>',
        priority: 'Medium',
        status: 'Pending',
        source: 'Customer Request',
        expectedDeliveryDate: '2026-05-15',
        productManagerName: '赵强',
        productManagerAvatarUrl: null,
        customerIds: ['cust-2'],
        customerNames: ['Globex 集团'],
        productLineIds: ['pl-3'],
        iterationIds: ['iter-2'],
    },
    {
        id: 'req-m05',
        title: '推送通知系统',
        description: '<p>支持 iOS/Android 双平台推送，含到达率监控。</p>',
        priority: 'Medium',
        status: 'Pending',
        source: 'Internal',
        expectedDeliveryDate: '2026-06-01',
        productManagerName: '周磊',
        productManagerAvatarUrl: null,
        customerIds: ['cust-2'],
        customerNames: ['Globex 集团'],
        productLineIds: ['pl-3'],
        iterationIds: ['iter-2'],
    },
    {
        id: 'req-m06',
        title: 'API 网关等保三级改造',
        description: '<p>通过等保三级安全评测所需的全部技术改造项。</p>',
        priority: 'Critical',
        status: 'In Progress',
        source: 'Compliance',
        expectedDeliveryDate: '2026-04-01',
        productManagerName: '张明',
        productManagerAvatarUrl: null,
        customerIds: ['cust-4', 'cust-5'],
        customerNames: ['未来智能', '蓝天网络'],
        productLineIds: ['pl-4'],
        iterationIds: ['iter-3'],
    },
    {
        id: 'req-m07',
        title: '数据查询性能优化',
        description: '<p>核心查询接口响应时间降低 50%。</p>',
        priority: 'Medium',
        status: 'Completed',
        source: 'Internal',
        expectedDeliveryDate: '2025-12-15',
        productManagerName: '王芳',
        productManagerAvatarUrl: null,
        customerIds: ['cust-1'],
        customerNames: ['Acme 科技'],
        productLineIds: ['pl-2'],
        iterationIds: ['iter-4'],
    },
    {
        id: 'req-m08',
        title: '统一设计语言与组件库',
        description: '<p>PC 端和移动端共享组件库，统一交互规范。</p>',
        priority: 'High',
        status: 'Pending',
        source: 'Internal',
        expectedDeliveryDate: '2026-05-15',
        productManagerName: '刘洋',
        productManagerAvatarUrl: null,
        customerIds: ['cust-2', 'cust-3'],
        customerNames: ['Globex 集团', '星辰科技'],
        productLineIds: ['pl-1', 'pl-3'],
        iterationIds: ['iter-6'],
    },
];

// ──────────────────────────────────────────
// 研发任务 (RDTask 格式) — 6 Product Demand + 6 Issue
// 分散关联到不同的迭代
// ──────────────────────────────────────────
export const mockIterationRDTasks: RDTask[] = [
    // ── iter-1 的任务 (4 条: 2 需求 + 2 缺陷) ──
    {
        id: 'task-m01',
        projectId: 'proj-mock',
        title: 'OAuth2.0 授权码流程实现',
        description: '实现标准 OAuth2.0 授权码流程',
        status: 'Developing',
        priority: 'Critical',
        category: 'Product Demand',
        assignedToName: '张明',
        customerNames: ['Acme 科技'],
        customerShortNames: ['Acme'],
        dueDate: '2026-03-10',
        iterationId: 'iter-1',
        productLineId: 'pl-1',
        productLineName: '核心平台',
    } as RDTask,
    {
        id: 'task-m02',
        projectId: 'proj-mock',
        title: '仪表盘拖拽布局引擎',
        description: '前端实现拖拽式仪表盘布局',
        status: 'Ready for Testing',
        priority: 'High',
        category: 'Product Demand',
        assignedToName: '王芳',
        customerNames: ['Acme 科技'],
        customerShortNames: ['Acme'],
        dueDate: '2026-03-20',
        iterationId: 'iter-1',
        productLineId: 'pl-2',
        productLineName: '数据分析套件',
    } as RDTask,
    {
        id: 'task-m03',
        projectId: 'proj-mock',
        title: 'Token 刷新时偶发 401 错误',
        description: '并发请求时 Token 刷新竞态导致 401',
        status: 'Testing',
        priority: 'Critical',
        category: 'Issue',
        assignedToName: '李娜',
        customerNames: ['星辰科技'],
        customerShortNames: ['星辰'],
        dueDate: '2026-03-05',
        iterationId: 'iter-1',
        productLineId: 'pl-1',
        productLineName: '核心平台',
    } as RDTask,
    {
        id: 'task-m04',
        projectId: 'proj-mock',
        title: '仪表盘大数据量渲染卡顿',
        description: '超过 10 万行数据时图表渲染超过 5 秒',
        status: 'New',
        priority: 'High',
        category: 'Issue',
        assignedToName: '赵强',
        customerNames: ['Acme 科技'],
        customerShortNames: ['Acme'],
        dueDate: '2026-03-25',
        iterationId: 'iter-1',
        productLineId: 'pl-2',
        productLineName: '数据分析套件',
    } as RDTask,

    // ── iter-2 的任务 (2 条: 1 需求 + 1 缺陷) ──
    {
        id: 'task-m05',
        projectId: 'proj-mock',
        title: '离线数据缓存引擎开发',
        description: '基于 IndexedDB 的离线数据缓存引擎',
        status: 'New',
        priority: 'Medium',
        category: 'Product Demand',
        assignedToName: '陈伟',
        customerNames: ['Globex 集团'],
        customerShortNames: ['Globex'],
        dueDate: '2026-05-01',
        iterationId: 'iter-2',
        productLineId: 'pl-3',
        productLineName: '移动端应用',
    } as RDTask,
    {
        id: 'task-m06',
        projectId: 'proj-mock',
        title: '移动端首屏加载白屏问题',
        description: 'Android 部分机型首次启动白屏超过 3 秒',
        status: 'Developing',
        priority: 'High',
        category: 'Issue',
        assignedToName: '刘洋',
        customerNames: ['Globex 集团'],
        customerShortNames: ['Globex'],
        dueDate: '2026-04-20',
        iterationId: 'iter-2',
        productLineId: 'pl-3',
        productLineName: '移动端应用',
    } as RDTask,

    // ── iter-3 的任务 (3 条: 1 需求 + 2 缺陷) ──
    {
        id: 'task-m07',
        projectId: 'proj-mock',
        title: 'WAF 规则引擎重构',
        description: '升级 WAF 规则引擎以支持自定义安全策略',
        status: 'Under PRD',
        priority: 'Critical',
        category: 'Product Demand',
        assignedToName: '周磊',
        customerNames: ['未来智能', '蓝天网络'],
        customerShortNames: ['未来智能', '蓝天'],
        dueDate: '2026-03-30',
        iterationId: 'iter-3',
        productLineId: 'pl-4',
        productLineName: 'API 网关',
    } as RDTask,
    {
        id: 'task-m08',
        projectId: 'proj-mock',
        title: '限流策略在高并发下失效',
        description: '超过 5000 QPS 后限流计数器溢出',
        status: 'Tested',
        priority: 'Critical',
        category: 'Issue',
        assignedToName: '张明',
        customerNames: ['未来智能'],
        customerShortNames: ['未来智能'],
        dueDate: '2026-03-15',
        iterationId: 'iter-3',
        productLineId: 'pl-4',
        productLineName: 'API 网关',
    } as RDTask,
    {
        id: 'task-m09',
        projectId: 'proj-mock',
        title: 'SSL 证书自动续期失败',
        description: '当域名包含通配符时证书续期任务异常退出',
        status: 'Developing',
        priority: 'High',
        category: 'Issue',
        assignedToName: '周磊',
        customerNames: ['蓝天网络'],
        customerShortNames: ['蓝天'],
        dueDate: '2026-04-01',
        iterationId: 'iter-3',
        productLineId: 'pl-4',
        productLineName: 'API 网关',
    } as RDTask,

    // ── iter-6 的任务 (3 条: 2 需求 + 1 缺陷) ──
    {
        id: 'task-m10',
        projectId: 'proj-mock',
        title: '共享组件库 Storybook 搭建',
        description: '搭建 Storybook 文档站点及 CI 集成',
        status: 'Done PRD',
        priority: 'Medium',
        category: 'Product Demand',
        assignedToName: '刘洋',
        customerNames: [],
        customerShortNames: [],
        dueDate: '2026-04-15',
        iterationId: 'iter-6',
        productLineId: 'pl-1',
        productLineName: '核心平台',
    } as RDTask,
    {
        id: 'task-m11',
        projectId: 'proj-mock',
        title: '移动端深色模式适配',
        description: '全量页面适配深色主题',
        status: 'New',
        priority: 'Medium',
        category: 'Product Demand',
        assignedToName: '刘洋',
        customerNames: ['Globex 集团'],
        customerShortNames: ['Globex'],
        dueDate: '2026-05-20',
        iterationId: 'iter-6',
        productLineId: 'pl-3',
        productLineName: '移动端应用',
    } as RDTask,
    {
        id: 'task-m12',
        projectId: 'proj-mock',
        title: 'PC 端按钮组件在 Safari 下样式错乱',
        description: 'Safari 17 以下 flex gap 不生效导致布局错乱',
        status: 'Closed',
        priority: 'Low',
        category: 'Issue',
        assignedToName: '周磊',
        customerNames: ['星辰科技'],
        customerShortNames: ['星辰'],
        dueDate: '2026-03-10',
        iterationId: 'iter-6',
        productLineId: 'pl-1',
        productLineName: '核心平台',
    } as RDTask,
];
