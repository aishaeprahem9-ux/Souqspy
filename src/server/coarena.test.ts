import test from 'node:test';
import assert from 'node:assert/strict';
import { COARENA_MODEL_CHAIN, executeCoArenaChain } from './coarena';

test('enforces exact 4 CoArena models in strict priority order', () => {
  assert.deepEqual(
    COARENA_MODEL_CHAIN.map((m) => m.id),
    ['gemini-3-8-flash', 'deepseek-v4-1-flash-1017', 'gpt-6-luna', 'ergo-1-0']
  );
});

test('falls back from primary to deepseek when primary fails', async () => {
  const calledModels: string[] = [];
  const fakeFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}')) as { model: string };
    calledModels.push(body.model);
    if (body.model === 'gemini-3-8-flash') {
      return new Response('timeout', { status: 504 });
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'نص إعلاني مصري حقيقي' } }],
        usage: { total_tokens: 120 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const res = await executeCoArenaChain({
    apiKey: 'test-key',
    systemPrompt: 'sys',
    userPrompt: 'usr',
    dialect: 'egyptian',
    fetchImpl: fakeFetch,
  });

  assert.deepEqual(calledModels, ['gemini-3-8-flash', 'deepseek-v4-1-flash-1017']);
  assert.equal(res.ai_used, 'deepseek-v4-1-flash-1017');
  assert.equal(res.is_fallback, true);
  assert.equal(res.ui_label, 'تم باستخدام DeepSeek كبديل مؤقت');
});

test('throws when all 4 CoArena models fail', async () => {
  const fakeFetch: typeof fetch = async () => new Response('down', { status: 500 });
  await assert.rejects(() =>
    executeCoArenaChain({
      apiKey: 'test-key',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      dialect: 'gulf',
      fetchImpl: fakeFetch,
    })
  );
});

test('falls back safely when primary model returns an HTML gateway page', async () => {
  const fakeFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}')) as { model: string };
    if (body.model === 'gemini-3-8-flash') {
      return new Response('<!doctype html><html><body>504 Gateway Timeout</body></html>', {
        status: 504,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'مؤشر الانفجار: 78/100' } }],
        usage: { total_tokens: 90 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const res = await executeCoArenaChain({
    apiKey: 'test-key',
    systemPrompt: 'sys',
    userPrompt: 'trend',
    dialect: 'egyptian',
    fetchImpl: fakeFetch,
  });

  assert.equal(res.ai_used, 'deepseek-v4-1-flash-1017');
  assert.equal(res.content, 'مؤشر الانفجار: 78/100');
});

