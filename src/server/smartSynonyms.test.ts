import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverProductSynonyms, parseSynonymsFromAiContent } from './smartSynonyms';

test('parseSynonymsFromAiContent parses clean JSON objects and arrays safely', () => {
  const fromObj = parseSynonymsFromAiContent(
    '```json\n{"synonyms": ["عصارة فواكه", "عصارة بطيئة", "Juicer", "عصارة برتقال"]}\n```',
    'عصارة'
  );
  assert.deepEqual(fromObj, ['عصارة فواكه', 'عصارة بطيئة', 'Juicer', 'عصارة برتقال']);

  const fromArr = parseSynonymsFromAiContent('["ماكينة قهوة", "اسبريسو"]', 'قهوة');
  assert.deepEqual(fromArr, ['ماكينة قهوة', 'اسبريسو']);
});

test('discoverProductSynonyms returns dictionary hits immediately without calling AI or Redis', async () => {
  let called = false;
  const mockFetch = (async () => {
    called = true;
    throw new Error('Should not call external network for known dictionary term');
  }) as unknown as typeof fetch;

  const res = await discoverProductSynonyms({
    query: 'ساعة',
    dialect: 'egyptian',
    coarenaApiKey: 'dummy',
    upstashConfig: { url: 'https://redis.example.com', token: 'tok' },
    fetchImpl: mockFetch,
  });

  assert.equal(res.source, 'dictionary');
  assert.equal(res.synonyms.includes('سمارت ووتش'), true);
  assert.equal(called, false);
});

test('discoverProductSynonyms reads from Upstash cache for unseen products when present', async () => {
  const mockFetch = (async () => {
    return new Response(
      JSON.stringify({
        result: JSON.stringify({
          value: ['قناع وجه', 'ماسك كوري', 'face mask'],
          cachedAt: Date.now(),
        }),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const res = await discoverProductSynonyms({
    query: 'ماسك للبشرة',
    dialect: 'gulf',
    coarenaApiKey: 'dummy',
    upstashConfig: { url: 'https://redis.example.com', token: 'tok' },
    fetchImpl: mockFetch,
  });

  assert.equal(res.source, 'cache');
  assert.equal(res.synonyms.includes('ماسك كوري'), true);
  assert.equal(res.synonyms.includes('face mask'), true);
});

test('discoverProductSynonyms calls AI for brand-new unseen product, caches, and falls back morphologically if AI fails', async () => {
  const calls: string[] = [];
  const aiSuccessFetch = (async (url: RequestInfo | URL) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('redis.example.com')) {
      return new Response(JSON.stringify({ result: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                synonyms: ['موزع صابون', 'ديسبنسر صابون', 'soap dispenser', 'حامل صابون أوتوماتيك'],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const aiRes = await discoverProductSynonyms({
    query: 'ديسبنسر صابون',
    dialect: 'egyptian',
    coarenaApiKey: 'valid-key-token-placeholder',
    upstashConfig: { url: 'https://redis.example.com', token: 'tok' },
    fetchImpl: aiSuccessFetch,
  });

  assert.equal(aiRes.source, 'ai');
  assert.equal(aiRes.synonyms.includes('soap dispenser'), true);
  assert.equal(calls.length >= 2, true);

  const failingFetch = (async () => {
    throw new Error('Network unreachable');
  }) as unknown as typeof fetch;

  const fallbackRes = await discoverProductSynonyms({
    query: 'مطحنة توابل',
    dialect: 'moroccan',
    coarenaApiKey: 'valid-key-token-placeholder',
    upstashConfig: null,
    fetchImpl: failingFetch,
  });

  assert.equal(fallbackRes.source, 'morphological');
  assert.equal(fallbackRes.synonyms.includes('مطحنة توابل'), true);
  assert.equal(fallbackRes.synonyms.includes('مطحنات توابل'), true);
});
