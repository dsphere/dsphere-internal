/**
 * Seed default resource types with categories for deployment template tabs.
 */

import { randomUUID } from 'crypto';

const DEFAULT_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';

const DEFAULT_RESOURCE_TYPES = [
  // 服务拓扑 (service-topology)
  {
    name: '负载均衡器',
    description: '负载均衡器资源',
    category: 'service-topology',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '规格', type: 'enum', enumValues: ['基础版', '标准版', '高级版'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: 'API网关',
    description: 'API网关资源',
    category: 'service-topology',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '规格', type: 'enum', enumValues: ['基础版', '企业版'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: '服务网格',
    description: '服务网格资源',
    category: 'service-topology',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '类型', type: 'enum', enumValues: ['Istio', 'Linkerd'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },

  // 服务端资源 (server-resources)
  {
    name: '云服务器',
    description: '云服务器ECS资源',
    category: 'server-resources',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '规格', type: 'enum', enumValues: ['2核4G', '4核8G', '8核16G', '16核32G'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '操作系统', type: 'text', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: '数据库',
    description: '数据库资源',
    category: 'server-resources',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '类型', type: 'enum', enumValues: ['MySQL', 'PostgreSQL', 'SelectDB'], required: true },
      { name: '规格', type: 'enum', enumValues: ['基础版', '高可用版'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: '缓存服务',
    description: 'Redis缓存资源',
    category: 'server-resources',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '规格', type: 'enum', enumValues: ['2G', '4G', '8G', '16G'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: '消息队列',
    description: 'RocketMQ消息队列资源',
    category: 'server-resources',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '规格', type: 'enum', enumValues: ['基础版', '专业版'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },

  // 服务器OS (server-os)
  {
    name: 'OS镜像',
    description: '服务器操作系统镜像',
    category: 'server-os',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '版本', type: 'enum', enumValues: ['CentOS 7.9', 'Ubuntu 20.04', 'Ubuntu 22.04', 'Debian 11'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: 'OS补丁',
    description: '操作系统安全补丁',
    category: 'server-os',
    fields: [
      { name: '补丁编号', type: 'text', required: true },
      { name: '适用范围', type: 'enum', enumValues: ['全部', '特定版本'], required: true },
      { name: '紧急程度', type: 'enum', enumValues: ['高', '中', '低'], required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },

  // 桌面OS (desktop-os)
  {
    name: '桌面镜像',
    description: '桌面操作系统镜像',
    category: 'desktop-os',
    fields: [
      { name: '名称', type: 'text', required: true },
      { name: '版本', type: 'enum', enumValues: ['Windows 10', 'Windows 11', 'UOS', '银河麒麟'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: '办公软件',
    description: '办公软件配置',
    category: 'desktop-os',
    fields: [
      { name: '软件名称', type: 'text', required: true },
      { name: '版本', type: 'enum', enumValues: ['专业版', '家庭版', '企业版'], required: true },
      { name: '数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },

  // 部署方式 (deployment-method)
  {
    name: 'Docker容器',
    description: 'Docker容器部署配置',
    category: 'deployment-method',
    fields: [
      { name: '镜像名称', type: 'text', required: true },
      { name: '版本', type: 'text', required: true },
      { name: '容器数量', type: 'number', required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: 'Kubernetes集群',
    description: 'K8S集群部署配置',
    category: 'deployment-method',
    fields: [
      { name: '集群名称', type: 'text', required: true },
      { name: '节点数量', type: 'number', required: true },
      { name: 'K8S版本', type: 'enum', enumValues: ['1.27', '1.28', '1.29'], required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
  {
    name: 'Helm Chart',
    description: 'Helm Chart部署配置',
    category: 'deployment-method',
    fields: [
      { name: 'Chart名称', type: 'text', required: true },
      { name: '版本', type: 'text', required: true },
      { name: '命名空间', type: 'enum', enumValues: ['default', 'prod', 'staging'], required: true },
      { name: '备注', type: 'description', required: false },
    ],
  },
];

export const up = async function (knex) {
  const tableExists = await knex.schema.hasTable('resource_types');
  if (!tableExists) return;

  const hasTenantId = await knex.schema.hasColumn('resource_types', 'tenant_id');

  for (const rt of DEFAULT_RESOURCE_TYPES) {
    const exists = await knex('resource_types').where({ name: rt.name, category: rt.category }).first();
    if (exists) continue;

    const insertData = {
      id: randomUUID(),
      name: rt.name,
      description: rt.description,
      fields: JSON.stringify(rt.fields),
      category: rt.category,
      is_system: true,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    };
    if (hasTenantId) insertData.tenant_id = DEFAULT_TENANT_ID;
    await knex('resource_types').insert(insertData);
  }
};

export const down = async function (knex) {
  if (!(await knex.schema.hasTable('resource_types'))) return;
  await knex('resource_types').whereIn('name', DEFAULT_RESOURCE_TYPES.map(r => r.name)).del();
};
