const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getToken() {
  return sessionStorage.getItem('gea_token');
}

export function setToken(token) {
  if (token) sessionStorage.setItem('gea_token', token);
  else sessionStorage.removeItem('gea_token');
}

export async function apiFetch(path, { method = 'GET', body, headers = {}, isFormData = false } = {}) {
  const token = getToken();
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  if (!isFormData && body !== undefined) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body)
  });

  if (!res.ok) {
    let payload = {};
    try {
      payload = await res.json();
    } catch {
      payload = { error: `Error HTTP ${res.status}` };
    }
    const err = new Error(payload.error || 'Error en la solicitud');
    err.status = res.status;
    err.code = payload.code;
    throw err;
  }

  const contentType = res.headers.get('content-type') || '';
  if (res.status === 204) return null;
  if (contentType.includes('application/json')) return res.json();
  return res.blob();
}

export async function descargarArchivo(path, nombreArchivo) {
  const blob = await apiFetch(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
export const api = apiFetch;
