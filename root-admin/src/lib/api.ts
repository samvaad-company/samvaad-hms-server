/** Calls the root API (forwarded by next.config.ts). Changes carry `x-root-admin: 1`, which the server requires; a 401 means sign in again. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function api<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: { ...(method !== "GET" ? { "x-root-admin": "1" } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as { data?: T; error?: { code: string; message: string; details?: { fields?: { field: string; message: string }[] } } } | null;
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/login") && window.location.pathname !== "/login") {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    }
    const fields = json?.error?.details?.fields?.map((f) => `${f.field} ${f.message}`).join("; ");
    throw new ApiError(res.status, json?.error?.code ?? "ERROR", fields || json?.error?.message || `Request failed (${res.status})`);
  }
  return json?.data as T;
}

export const get = <T,>(path: string) => api<T>("GET", path);
export const post = <T,>(path: string, body?: unknown) => api<T>("POST", path, body ?? {});
export const put = <T,>(path: string, body: unknown) => api<T>("PUT", path, body);
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
