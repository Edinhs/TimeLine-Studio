import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from '../../server/config.js';
import { invokeModel } from '../../server/integrations.js';

afterEach(() => vi.unstubAllGlobals());

describe('contrato do Model Serving', () => {
  const config = { ...readConfig({}), databricksHost: 'https://workspace.example.invalid', servingEndpoint: 'databricks-claude-sonnet-5-5', databricksToken: 'test-token' };

  it('envia chat sem temperature e limita a saída da consulta', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"answer":"ok","sourceIds":[]}' } }] }) });
    vi.stubGlobal('fetch', fetch);
    const result = await invokeModel(config, [{ role: 'user', content: 'teste' }], undefined, { maxTokens: 1600 });
    expect(result).toContain('"answer":"ok"');
    expect(fetch).toHaveBeenCalledOnce();
    const [url, request] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/serving-endpoints/databricks-claude-sonnet-5-5/invocations');
    expect(JSON.parse(String(request.body))).toEqual({ messages: [{ role: 'user', content: 'teste' }], max_tokens: 1600 });
  });

  it('não mascara uma cota negada pelo endpoint', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    await expect(invokeModel(config, [])).rejects.toMatchObject({ status: 503, code: 'model_unavailable' });
  });


  it('aceita blocos de texto do Chat Completions em modelos Claude novos', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: [{ type: 'thinking', text: 'ignorar' }, { type: 'text', text: '{"answer":"ok"}' }] } }] }) }));
    await expect(invokeModel(config, [])).resolves.toBe('{"answer":"ok"}');
  });
});
