import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../app';

async function mcpRequest(body: Record<string, unknown>) {
  return app.request('/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify(body),
  });
}

describe('public MCP endpoint', () => {
  it('initializes a stateless MCP session', async () => {
    const res = await mcpRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'lamp-test', version: '1.0.0' },
      },
    });

    expect(res.status).toBe(200);
    const body = z
      .object({
        jsonrpc: z.literal('2.0'),
        id: z.literal(1),
        result: z.object({
          serverInfo: z.object({ name: z.string(), version: z.string() }),
        }),
      })
      .parse(await res.json());
    expect(body).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        serverInfo: { name: 'Lamp', version: '1.0.0' },
      },
    });
  });

  it('lists the five read-only Lamp tools', async () => {
    const res = await mcpRequest({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });

    expect(res.status).toBe(200);
    const body = z
      .object({
        result: z.object({
          tools: z.array(z.object({ name: z.string() })),
        }),
      })
      .parse(await res.json());
    const names = body.result.tools.map((tool) => tool.name);
    expect(names).toEqual([
      'find_verses_for_moment',
      'find_verses_for_situation',
      'get_passage',
      'lookup_reference',
      'check_saying',
    ]);
  });

  it('requires a reference before check_saying can verify text', async () => {
    const res = await mcpRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'check_saying',
        arguments: { saying: 'God is love', translation: 'BSB' },
      },
    });

    expect(res.status).toBe(200);
    const body = z
      .object({
        result: z.object({
          isError: z.boolean().optional(),
          content: z.array(z.object({ text: z.string() })),
        }),
      })
      .parse(await res.json());
    expect(body.result.isError).not.toBe(true);
    expect(JSON.parse(body.result.content[0]?.text ?? '{}')).toMatchObject({
      verified: false,
      status: 'reference_required',
      saying: 'God is love',
      translation: 'BSB',
    });
  });

  it('allows cross-origin MCP clients', async () => {
    const res = await app.request('/mcp', {
      method: 'OPTIONS',
      headers: { Origin: 'https://chatgpt.com' },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });
});
