import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createMcpServer } from './tools';

export const mcp = new Hono();

mcp.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Mcp-Session-Id', 'Last-Event-ID', 'Mcp-Protocol-Version'],
    exposeHeaders: ['Mcp-Session-Id', 'Mcp-Protocol-Version'],
  }),
);

mcp.all('/', async (c) => {
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  const server = createMcpServer();
  await server.connect(transport);
  return transport.handleRequest(c.req.raw);
});
