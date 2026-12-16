import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../app';
import { NotFoundError } from '../lib/errors';
import { findSayingMatch, normalizeSaying, toolError } from './tools';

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

  describe('MCP tool safeguards', () => {
    it('matches a saying across adjacent verses', () => {
      expect(
        findSayingMatch(
          [
            { osis: 'PSA.34.18', text: 'The LORD is near' },
            { osis: 'PSA.34.19', text: 'to the brokenhearted.' },
          ],
          'near to the brokenhearted',
        ),
      ).toEqual({
        osis: 'PSA.34.18-PSA.34.19',
        text: 'The LORD is near to the brokenhearted.',
      });

      expect(
        findSayingMatch(
          [
            { osis: 'PSA.34.18', text: 'The LORD is near' },
            { osis: 'PSA.34.19', text: 'to the brokenhearted.' },
          ],
          'brokenhearted',
        ),
      ).toEqual({
        osis: 'PSA.34.19',
        text: 'to the brokenhearted.',
      });
    });

    it('matches sayings only at normalized word or phrase boundaries', () => {
      const verse = normalizeSaying('Put your trust in God.');
      expect(` ${verse} `.includes(` ${normalizeSaying('trust')} `)).toBe(true);
      expect(` ${verse} `.includes(` ${normalizeSaying('rust')} `)).toBe(false);

      expect(
        ` ${normalizeSaying('Put your trust in God.')} `.includes(
          ` ${normalizeSaying('your trust')} `,
        ),
      ).toBe(true);
    });

    it('redacts unexpected tool errors but preserves typed API errors', () => {
      const unexpected = toolError(new Error('database password and internal host'));
      expect(JSON.parse(unexpected.content[0]?.text ?? '{}')).toEqual({
        error: {
          code: 'internal',
          message: 'The MCP tool could not complete the request',
        },
      });

      const typed = toolError(new NotFoundError('No context for this reference'));
      expect(JSON.parse(typed.content[0]?.text ?? '{}')).toEqual({
        error: { code: 'not_found', message: 'No context for this reference' },
      });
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
