export const DEFAULT_FETCH_TIMEOUT_MS = 5_000;

export interface FetchJsonOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** GET de un JSON de configuración con timeout. Lanza ante red, timeout, estado no 2xx o cuerpo no JSON. */
export async function fetchJson(url: string, options: FetchJsonOptions = {}): Promise<unknown> {
  const doFetch = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await doFetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-cache',
    });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error(`${url}: timeout de ${timeoutMs} ms`, { cause: error });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
