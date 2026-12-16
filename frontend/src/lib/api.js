const BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";
const PREFIX = "/api/v1";

export class ApiError extends Error {
  constructor(message, status, fields) {
    super(message);
    this.status = status;
    this.fields = fields || {};
  }
}

const getToken = () => { try { return localStorage.getItem("token"); } catch { return null; } };

export async function api(path, { method = "GET", body, form, signal } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";

  let res;
  try {
    res = await fetch(`${BASE}${PREFIX}${path}`, {
      method, headers, signal,
      body: form || (body ? JSON.stringify(body) : undefined),
    });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new ApiError("Can’t reach the server. Check your connection and try again.", 0);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new Event("auth:expired"));
    throw new ApiError(data.error || "Something went wrong. Please try again.", res.status, data.fields);
  }
  return data;
}