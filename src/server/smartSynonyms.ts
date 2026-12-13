import { executeCoArenaChain, type ArabDialect } from './coarena';
import {
  expandDialectSynonyms,
  hasKnownSynonymGroup,
} from '../utils/arabCountries';
import { normalizeArabicSearchText } from '../utils/adSearchAndError';
import { getCache, setCache, type UpstashConfig } from '../../lib/upstash';

export const SYNONYMS_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface SmartSynonymsResult {
  synonyms: string[];
  source: 'dictionary' | 'ai' | 'cache' | 'morphological';
}

function cleanAiSynonymsList(rawList: unknown, originalQuery: string): string[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>([normalizeArabicSearchText(originalQuery)]);
  const out: string[] = [];

  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const trimmed = item.replace(/[\r\n"'`•*-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 36) continue;
    const norm = normalizeArabicSearchText(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(trimmed);
    if (out.length >= 8) break;
  }
  return out;
}

export function parseSynonymsFromAiContent(content: string, originalQuery: string): string[] {
  const cleaned = String(content || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as { synonyms?: unknown };
      const list = cleanAiSynonymsList(parsed.synonyms, originalQuery);
      if (list.length > 0) return list;
    } catch {
      // fall through to array match
    }
  }

  const arrMatch = cleaned.match(/\[[\s\S]*\]/);
  if (arrMatch) {
    try {
      const parsedArr = JSON.parse(arrMatch[0]) as unknown;
      const list = cleanAiSynonymsList(parsedArr, originalQuery);
      if (list.length > 0) return list;
    } catch {
      // fall through
    }
  }

  return [];
}

export async function discoverProductSynonyms(params: {
  query: string;
  dialect?: ArabDialect;
  coarenaApiKey?: string;
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<SmartSynonymsResult> {
  const {
    query,
    dialect = 'egyptian',
    coarenaApiKey,
    upstashConfig,
    fetchImpl = fetch,
  } = params;

  const cleanQuery = query.trim().slice(0, 100);
  if (!cleanQuery) {
    return { synonyms: [], source: 'morphological' };
  }

  const baseSynonyms = expandDialectSynonyms(cleanQuery, dialect);
  if (hasKnownSynonymGroup(cleanQuery)) {
    return { synonyms: baseSynonyms, source: 'dictionary' };
  }

  const normKey = normalizeArabicSearchText(cleanQuery).replace(/\s+/g, '_');
  const cacheKey = `syn:v1:${normKey}:${dialect}`;

  try {
    const cached = await getCache<string[]>(cacheKey, {
      config: upstashConfig,
      maxAgeMs: SYNONYMS_CACHE_TTL_SECONDS * 1000,
      fetchImpl,
    });
    if (cached && Array.isArray(cached.data) && cached.data.length > 0) {
      return {
        synonyms: Array.from(new Set([...baseSynonyms, ...cached.data])),
        source: 'cache',
      };
    }
  } catch {
    // proceed cleanly to AI discovery
  }

  if (coarenaApiKey && coarenaApiKey.trim()) {
    try {
      const aiRes = await executeCoArenaChain({
        apiKey: coarenaApiKey.trim(),
        dialect,
        timeoutMs: 4500,
        totalDeadlineMs: 8500,
        fetchImpl,
        systemPrompt:
          'أنت خبير تجارة إلكترونية في الوطن العربي. أعد فقط JSON بصيغة {"synonyms": ["..."]} يحتوي على 5 إلى 7 مرادفات حقيقية ومختصرة لهذا المنتج باللهجات العربية (المصرية والخليجية والمغربية والشامية) والاسم الإنجليزي التجاري الشائع له، بدون جمل طويلة أو شروحات.',
        userPrompt: `المنتج: "${cleanQuery}"\nاللهجة المفضلة: ${dialect}\nأعطني المرادفات التجارية التي يستخدمها التجار في إعلانات فيسبوك وتيك توك فقط بصيغة JSON.`,
      });

      const discovered = parseSynonymsFromAiContent(aiRes.content, cleanQuery);
      if (discovered.length > 0) {
        const merged = Array.from(new Set([...baseSynonyms, ...discovered]));
        await setCache(cacheKey, discovered, SYNONYMS_CACHE_TTL_SECONDS, {
          config: upstashConfig,
          fetchImpl,
        }).catch(() => {});
        return { synonyms: merged, source: 'ai' };
      }
    } catch {
      // gracefully fall back to morphological Arabic expansion
    }
  }

  return { synonyms: baseSynonyms, source: 'morphological' };
}
