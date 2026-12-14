export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { retries?: number } = {}
): Promise<T> {
  const { retries = 1, headers, ...rest } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(headers || {}),
        },
        ...rest,
      });

      const text = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }

      if (!res.ok) {
        const msg =
          (typeof data.error === 'string' && data.error) ||
          `Request failed with status ${res.status}`;
        throw new ApiError(msg, res.status, data);
      }

      return data as T;
    } catch (err) {
      lastError = err;
      // Only retry on network errors or 502/503/504, never on 4xx validation/auth errors
      const isRetryable =
        !(err instanceof ApiError) || (err.status >= 502 && err.status <= 504);
      if (!isRetryable || attempt === retries) {
        throw err;
      }
      await sleep(400 * Math.pow(2, attempt));
    }
  }

  throw lastError;
}

export const api = {
  get: <T>(url: string) => apiRequest<T>(url, { method: 'GET', retries: 2 }),
  post: <T>(url: string, body?: unknown, retries = 1) =>
    apiRequest<T>(url, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      retries,
    }),
  put: <T>(url: string, body?: unknown) =>
    apiRequest<T>(url, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      retries: 1,
    }),
  patch: <T>(url: string, body?: unknown) =>
    apiRequest<T>(url, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      retries: 1,
    }),
  delete: <T>(url: string) => apiRequest<T>(url, { method: 'DELETE', retries: 0 }),
};
