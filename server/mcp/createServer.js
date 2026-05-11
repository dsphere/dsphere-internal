import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerTicketReadTools, registerTicketWriteTools } from './tools/ticketTools.js';
import { registerAiReadTools, registerAiWriteTools } from './tools/aiTools.js';
import { registerSmartWriteTools } from './tools/smartTools.js';

export function createMcpServer(permission = 'read') {
  const server = new McpServer({
    name: 'dsphere-tickets',
    version: '1.0.0',
  });

  registerTicketReadTools(server);
  registerAiReadTools(server);

  if (permission === 'write') {
    registerTicketWriteTools(server);
    registerAiWriteTools(server);
    registerSmartWriteTools(server);
  }

  return server;
}
