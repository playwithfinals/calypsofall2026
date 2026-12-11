import { generateFieldNote } from './fieldNotes.js';

// AI notes come from the server (Lovable AI). Without a key, notes come
// from the local rules.
import { requestFieldNote } from '../fieldNote.functions';

const CACHE_KEY = 'oa-field-notes-v5'; // bump when the note style changes
let liveUnavailable = false; // set when the server has no key, so we stop asking

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeCache(cache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // storage full or off; the cache is optional
  }
}

// Resolves to { text, source }, where source is 'live' (AI) or 'local'
// (rules). The label under the note reads it. Cached AI notes stay 'live'.
export async function getFieldNote(float) {
  const cache = readCache();
  if (cache[float.wmo]) return cache[float.wmo];

  if (!liveUnavailable) {
    try {
      const res = await Promise.race([
        requestFieldNote({
          data: {
            wmo: float.wmo,
            surfaceTempC: float.surfaceTempC,
            maxDepthDbar: float.maxDepthDbar,
            time: float.time,
          },
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000)),
      ]);
      if (res?.note) {
        const result = { text: res.note, source: 'live' };
        cache[float.wmo] = result;
        writeCache(cache);
        return result;
      }
      if (res?.reason === 'not_configured') liveUnavailable = true;
    } catch {
      // network error, timeout or bad input: use the local rules
    }
  }

  return { text: generateFieldNote(float), source: 'local' };
}
