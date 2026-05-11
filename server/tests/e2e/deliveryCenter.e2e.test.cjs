/**
 * E2E tests for Delivery Center APIs
 * Tests real HTTP requests against a running server (no mocks)
 *
 * Start server first: ALLOW_HEADER_AUTH=true NODE_ENV=development node index.js
 * Then run: node tests/e2e/deliveryCenter.e2e.test.js
 *
 * Or use: npm run test:e2e (see package.json)
 */

const http = require('http');

const BASE = 'http://localhost:8443';
const headers = {
  'x-user-id': '6',
  'x-tenant-id': '38be1d65-652b-4384-9e1e-7c2aa2b77478',
  'Content-Type': 'application/json',
};

let passed = 0;
let failed = 0;

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers,
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function assert(condition, msg) {
  if (condition) {
    console.log(`  ✓ ${msg}`);
    passed++;
  } else {
    console.log(`  ✗ ${msg}`);
    failed++;
  }
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function waitForServer(maxRetries = 30) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await request('GET', '/api/delivery-center/capacity/templates');
      if (res.status !== 403) return true;
    } catch {}
    await sleep(1000);
    process.stdout.write('.');
  }
  return false;
}

async function runTests() {
  console.log('\n=== Delivery Center E2E Tests ===\n');
  console.log('Waiting for server...');
  const ready = await waitForServer();
  if (!ready) {
    console.log('\n✗ Server not ready after 30s');
    process.exit(1);
  }
  console.log('\nServer ready!\n');

  // ============================================================
  // Capacity Templates API
  // ============================================================
  console.log('[Capacity Templates]');

  let res = await request('GET', '/api/delivery-center/capacity/templates');
  assert(res.status === 200, 'GET /capacity/templates returns 200');
  assert(res.body.code === 0, 'Response code is 0');
  assert(Array.isArray(res.body.data), 'Data is array');
  if (res.body.data.length > 0) {
    assert(res.body.data[0].hasOwnProperty('code'), 'Template has code');
    assert(res.body.data[0].hasOwnProperty('name'), 'Template has name');
  }
  console.log('');

  // ============================================================
  // Capacity Evaluate API (POC)
  // ============================================================
  console.log('[Capacity Evaluate - POC]');

  const templateCode = res.body.data[0]?.code || 'aliyun_all_hosted';
  res = await request('POST', '/api/delivery-center/capacity/evaluate', {
    templateCode,
    input: { isPoc: true }
  });
  assert(res.status === 200, 'POST /capacity/evaluate (POC) returns 200');
  assert(res.body.code === 0, 'Response code is 0');
  assert(Array.isArray(res.body.data.groups), 'Result has groups array');
  assert(res.body.data.groups.some(g => g.id === 'poc'), 'POC group exists');
  console.log('');

  // ============================================================
  // Capacity Evaluate API (with choices)
  // ============================================================
  console.log('[Capacity Evaluate - with choices]');

  res = await request('POST', '/api/delivery-center/capacity/evaluate', {
    templateCode,
    input: {
      isPoc: false,
      userCount: 1000,
      choices: {
        deploy_mode: 'aliyun_hosted',
        capacity_tier: 'multi_instances',
        middleware_mode: 'alicloud_hosted',
        storage_module: 'aliyun_oss',
        online_document: 'aliyun_imm',
        security_gateway: 'none',
        record_type: 'none'
      }
    }
  });
  assert(res.status === 200, 'POST /capacity/evaluate (choices) returns 200');
  assert(res.body.code === 0, 'Response code is 0');
  assert(Array.isArray(res.body.data.groups), 'Result has groups');
  assert(res.body.data.meta.isPoc === false, 'Meta isPoc is false');
  console.log('');

  // ============================================================
  // Resource Types API
  // ============================================================
  console.log('[Resource Types]');

  // Create
  res = await request('POST', '/api/delivery-center/resource-types', {
    name: 'E2E测试资源类型',
    description: 'E2E测试描述',
    fields: [
      { name: '规格', type: 'enum', enumValues: ['A', 'B'], required: true }
    ]
  });
  assert(res.status === 200, 'POST /resource-types creates resource type');
  assert(res.body.code === 0, 'Response code is 0');
  const rtId = res.body.data.id;
  assert(rtId, 'Created resource type has ID');

  // List
  res = await request('GET', '/api/delivery-center/resource-types');
  assert(res.status === 200, 'GET /resource-types returns 200');
  assert(Array.isArray(res.body.data), 'Data is array');
  const created = res.body.data.find(r => r.id === rtId);
  assert(created, 'Created resource type appears in list');
  assert(created.name === 'E2E测试资源类型', 'Name matches');

  // Update
  res = await request('PUT', `/api/delivery-center/resource-types/${rtId}`, {
    name: 'E2E测试资源类型_已更新'
  });
  assert(res.status === 200, 'PUT /resource-types/:id updates');
  assert(res.body.data.name === 'E2E测试资源类型_已更新', 'Name updated');

  // Delete
  res = await request('DELETE', `/api/delivery-center/resource-types/${rtId}`);
  assert(res.status === 200, 'DELETE /resource-types/:id deletes');
  console.log('');

  // ============================================================
  // Deployment Templates API
  // ============================================================
  console.log('[Deployment Templates]');

  // Create
  res = await request('POST', '/api/delivery-center/deployment-templates', {
    name: 'E2E测试模板',
    environment: 'PRE',
    user_range: '≤100',
    middleware: 'MySQL',
    modules: [
      { moduleKey: 'service-topology', resourceItems: [], description: '服务拓扑' },
      { moduleKey: 'server-resources', resourceItems: [], description: '' }
    ]
  });
  assert(res.status === 200, 'POST /deployment-templates creates template');
  assert(res.body.code === 0, 'Response code is 0');
  const tmplId = res.body.data.id;
  assert(tmplId, 'Created template has ID');
  assert(Array.isArray(res.body.data.modules), 'Template has modules array');

  // List
  res = await request('GET', '/api/delivery-center/deployment-templates');
  assert(res.status === 200, 'GET /deployment-templates returns 200');
  assert(Array.isArray(res.body.data), 'Data is array');
  const createdTmpl = res.body.data.find(t => t.id === tmplId);
  assert(createdTmpl, 'Created template appears in list');

  // Filter by environment
  res = await request('GET', '/api/delivery-center/deployment-templates?environment=PRE');
  assert(res.status === 200, 'GET /deployment-templates?environment=PRE returns 200');
  assert(Array.isArray(res.body.data), 'Data is array');
  const preTmples = res.body.data.filter(t => t.environment === 'PRE');
  assert(preTmples.length > 0, 'PRE templates exist');

  // Update
  res = await request('PUT', `/api/delivery-center/deployment-templates/${tmplId}`, {
    name: 'E2E测试模板_已更新'
  });
  assert(res.status === 200, 'PUT /deployment-templates/:id updates');
  assert(res.body.data.name === 'E2E测试模板_已更新', 'Name updated');

  // Duplicate
  res = await request('POST', `/api/delivery-center/deployment-templates/${tmplId}/duplicate`);
  assert(res.status === 200, 'POST /deployment-templates/:id/duplicate creates copy');
  assert(res.body.data.name.includes('Copy'), 'Duplicated name contains Copy');
  const dupId = res.body.data.id;

  // Cleanup
  await request('DELETE', `/api/delivery-center/deployment-templates/${tmplId}`);
  if (dupId) await request('DELETE', `/api/delivery-center/deployment-templates/${dupId}`);
  console.log('');

  // ============================================================
  // Summary
  // ============================================================
  console.log('=== Results ===');
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log('');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(e => {
  console.error('Test runner error:', e.message);
  process.exit(1);
});
