export type HeaderMap = Record<string, string>;

/** Normalizes Headers, [key, value][] and plain objects into a lowercase map. */
export function readHeaderSource(source: unknown): HeaderMap {
  const out: HeaderMap = {};
  if (!source || typeof source !== 'object') return out;

  const value = source as {
    forEach?: (cb: (v: string, k: string) => void) => void;
    get?: (k: string) => string | null;
  };

  if (typeof value.forEach === 'function' && typeof value.get === 'function') {
    value.forEach((v, k) => {
      out[String(k).toLowerCase()] = String(v);
    });
    return out;
  }

  if (Array.isArray(source)) {
    for (const pair of source) {
      if (Array.isArray(pair) && pair.length >= 2) {
        out[String(pair[0]).toLowerCase()] = String(pair[1]);
      }
    }
    return out;
  }

  for (const key of Object.keys(source as Record<string, unknown>)) {
    out[key.toLowerCase()] = String((source as Record<string, unknown>)[key]);
  }
  return out;
}

export function requestUrl(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object' && 'url' in input) {
    return String((input as { url: unknown }).url);
  }
  return '';
}

export interface Credentials {
  authorization?: string;
  csrf?: string;
}

export function extractCredentials(headers: HeaderMap): Credentials {
  return {
    authorization: headers.authorization,
    csrf: headers['x-csrf-token'],
  };
}
