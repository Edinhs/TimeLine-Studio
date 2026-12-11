import { localeTag, t } from './i18n';
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public details?: unknown) { super(message); }
}

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: 'same-origin', ...init,
    headers: { ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...init?.headers } });
  const type = response.headers.get('content-type') || '';
  const result = type.includes('json') ? await response.json() : await response.text();
  if (!response.ok) throw new ApiError(result?.error?.message || result?.message || String(result) || 'Não foi possível concluir a operação.', response.status, result?.error?.code, result?.error?.details);
  return result as T;
}

export async function uploadWithProgress<T = any>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  if (typeof XMLHttpRequest === 'undefined') {
    onProgress?.(100);
    return api<T>(path, { method: 'POST', body: formData });
  }
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api${path}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, Math.max(1, Math.round((event.loaded / event.total) * 100))));
      }
    };
    xhr.onload = () => {
      const contentType = xhr.getResponseHeader('content-type') || '';
      let parsed: any = xhr.responseText;
      if (contentType.includes('json')) {
        try { parsed = JSON.parse(xhr.responseText || '{}'); } catch { parsed = {}; }
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(parsed as T);
      } else {
        reject(new ApiError(
          parsed?.error?.message || parsed?.message || String(parsed || 'Não foi possível concluir a operação.'),
          xhr.status,
          parsed?.error?.code,
          parsed?.error?.details,
        ));
      }
    };
    xhr.onerror = () => reject(new ApiError('Não foi possível enviar o arquivo. Verifique a conexão e tente novamente.', 0));
    xhr.send(formData);
  });
}

export const post = <T = any,>(path: string, data?: unknown) => api<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) });
export const put = <T = any,>(path: string, data: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(data) });
export const patch = <T = any,>(path: string, data: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(data) });
export const remove = <T = any,>(path: string) => api<T>(path, { method: 'DELETE' });

export const fmtDate = (value?: string) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(localeTag(), { day: '2-digit', month: 'short', year: 'numeric' }).replace(/\./g, '') : t('Não definida');
export const fmtTime = (value?: string) => value ? new Date(value).toLocaleString(localeTag(), { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const copy = <T,>(value: T): T => structuredClone(value);
export const makeId = () => crypto.randomUUID();
export const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
