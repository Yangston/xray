export function getApiBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (configured === "same-origin" && typeof window !== "undefined") {
    return window.location.origin;
  }
  if (configured === "same-origin") return "http://localhost:8000";
  if (typeof window === "undefined") return configured || "http://localhost:8000";

  const pageHost = window.location.hostname;
  const fallback = `${window.location.protocol}//${pageHost}:8000`;
  if (!configured) return fallback;

  try {
    const url = new URL(configured);
    const configuredIsLoopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
    const pageIsLoopback = pageHost === "localhost" || pageHost === "127.0.0.1" || pageHost === "::1";
    if (configuredIsLoopback && !pageIsLoopback) {
      url.hostname = pageHost;
      return url.toString().replace(/\/$/, "");
    }
    return configured.replace(/\/$/, "");
  } catch {
    return fallback;
  }
}

export function getApiWebSocketUrl(path: string) {
  const url = new URL(getApiBaseUrl());
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = path;
  url.search = "";
  return url.toString();
}
