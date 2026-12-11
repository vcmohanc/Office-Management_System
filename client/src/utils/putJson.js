import { apiFetch } from './apiFetch.js';

/**
 * PUTs a JSON body and reports whether the server accepted it.
 * Never throws: network errors and non-2xx responses come back as { ok: false, message }.
 */
export async function putJson(url, body) {
  try {
    const res = await apiFetch(url, { method: 'PUT', body: JSON.stringify(body) });
    if (res.ok) return { ok: true };
    const err = await res.json().catch(() => ({}));
    return { ok: false, message: err.message || err.error || `通信エラー（${res.status}）` };
  } catch (e) {
    return { ok: false, message: e?.message || String(e) };
  }
}
