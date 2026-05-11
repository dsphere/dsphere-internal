import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { getConfig } from './config.js';
import { createMcpServer } from './createServer.js';

const config = getConfig();
const server = createMcpServer(config.permission);

process.stderr.write(`[dsphere-mcp] stdio mode | permission=${config.permission} baseUrl=${config.baseUrl}\n`);

const transport = new StdioServerTransport();
await server.connect(transport);
