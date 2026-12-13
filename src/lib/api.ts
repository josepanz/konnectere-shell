import { parseProblemDetails, type ProblemDetails } from '@konnectere/contracts';

/** Cabecera interna (se elimina antes de enviar): suprime el toast global para esa llamada. */
export const SILENT_HEADER = 'X-Knx-Silent';

/** Endpoints de auth donde un 401 es parte del flujo normal (no implica sesión expirada). */
const AUTH_FLOW_PATH = /\/api\/auth\/v\d+\/(session|login|password|providers|callback)(\/|\?|$)/;

export interface ApiFetchOptions {
  baseFetch?: typeof fetch;
  /** Llamado ante un 401 fuera del flujo de auth (sesión expirada o revocada). */
  onUnauthorized: () => void;
  /** Muestra un aviso (toast) por errores problem+json relevantes o fallos de red. */
  /** Título del aviso de fallo de red (por defecto en español; el shell lo traduce). */
  offlineTitle?: () => string;
  notify: (message: { title: string; description?: string; id: string }) => void;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.pathname + input.search : input.url;
}

function pickSilent(init?: RequestInit): { init?: RequestInit; silent: boolean } {
  if (!init?.headers) return { init, silent: false };
  const headers = new Headers(init.headers);
  const silent = headers.has(SILENT_HEADER);
  headers.delete(SILENT_HEADER);
  return { init: { ...init, headers }, silent };
}

/** Errores que el shell avisa globalmente; 400/404/409/422 los resuelve cada módulo en su UI. */
function isGloballyNotified(status: number): boolean {
  return status >= 500 || status === 403 || status === 429;
}

/**
 * `fetch` con políticas globales del shell: 401 -> sesión expirada, problem+json relevante -> aviso
 * y fallos de red -> aviso. Se inyecta en el `HttpClient` de cada módulo.
 */
export function createApiFetch(options: ApiFetchOptions): typeof fetch {
  const baseFetch = options.baseFetch ?? ((input, init) => fetch(input, init));
  return async (input, rawInit) => {
    const { init, silent } = pickSilent(rawInit);
    let response: Response;
    try {
      response = await baseFetch(input, init);
    } catch (error) {
      if (!silent && !(error instanceof DOMException && error.name === 'AbortError')) {
        options.notify({
          id: 'network',
          title: options.offlineTitle?.() ?? 'Sin conexión con el servidor',
        });
      }
      throw error;
    }
    if (response.status === 401 && !AUTH_FLOW_PATH.test(requestUrl(input))) {
      options.onUnauthorized();
    } else if (!silent && isGloballyNotified(response.status)) {
      const problem = await readProblem(response);
      options.notify({
        id: `${response.status}:${problem.title}`,
        title: problem.title,
        ...(problem.detail ? { description: problem.detail } : {}),
      });
    }
    return response;
  };
}

async function readProblem(response: Response): Promise<ProblemDetails> {
  try {
    const parsed = parseProblemDetails(await response.clone().json());
    if (parsed) return parsed;
  } catch {
    // cuerpo no JSON: se usa el estado HTTP
  }
  return { title: response.statusText || `Error ${response.status}`, status: response.status };
}
