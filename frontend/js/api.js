// Every data request goes through here. Endpoints are listed in docs/API.md.
import { config, demoMode } from './config.js';
import { getToken } from './session.js';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(method, path, { query, body } = {}) {
  const params = new URLSearchParams(
    Object.entries(query || {}).filter(([, v]) => v !== '' && v !== undefined && v !== null));
  if (demoMode) {
    const { demoRequest } = await import('./demo-api.js');
    return demoRequest(method, path, Object.fromEntries(params), body);
  }

  const headers = {};
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const isForm = body instanceof FormData;
  if (body && !isForm) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`${config.apiBaseUrl}${path}${params.size ? `?${params}` : ''}`, {
      method, headers, body: isForm ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error || 'The request failed.', response.status);
  return data;
}

export const api = {
  get: (path, query) => request('GET', path, { query }),
  post: (path, body) => request('POST', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
};
