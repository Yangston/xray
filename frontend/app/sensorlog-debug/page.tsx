"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, CheckCircle2, Clipboard, Play, RadioTower, RefreshCw, Server, Wifi, XCircle } from "lucide-react";
import { getApiBaseUrl, getApiWebSocketUrl } from "@/lib/apiBase";
import type { SensorLogSample, SensorLogStatus } from "@/types";

type DebugPayload = {
  status: SensorLogStatus;
  latest: SensorLogSample | null;
  expected: {
    sensorLogTarget: string;
    backendHttp: string;
    webSocketPath: string;
  };
};

type WsEvent = {
  id: string;
  timestamp: number;
  kind: "open" | "sample" | "close" | "error";
  message: string;
  sample?: SensorLogSample;
};

function valueText(value: unknown) {
  if (value === null || value === undefined || value === "") return "none";
  if (typeof value === "number") return Number.isFinite(value) ? value.toFixed(Math.abs(value) >= 100 ? 0 : 3) : "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function Field({ label, value, tone = "neutral" }: { label: string; value: unknown; tone?: "neutral" | "good" | "bad" | "warn" }) {
  const toneClass = {
    neutral: "border-white/10 bg-white/[0.06]",
    good: "border-lime-200/40 bg-lime-300/12",
    bad: "border-rose-200/45 bg-rose-400/12",
    warn: "border-amber-200/45 bg-amber-300/12"
  }[tone];
  return (
    <div className={`min-w-0 rounded-md border px-3 py-2 ${toneClass}`}>
      <dt className="truncate text-[10px] font-black uppercase tracking-normal text-cyan-100/60">{label}</dt>
      <dd className="mt-1 break-words text-xs font-bold text-white">{valueText(value)}</dd>
    </div>
  );
}

function statusTone(ok: boolean | null) {
  if (ok === null) return "warn";
  return ok ? "good" : "bad";
}

export default function SensorLogDebugPage() {
  const [debug, setDebug] = useState<DebugPayload | null>(null);
  const [statusError, setStatusError] = useState("");
  const [wsConnected, setWsConnected] = useState(false);
  const [events, setEvents] = useState<WsEvent[]>([]);
  const [selfTestStatus, setSelfTestStatus] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [wsUrl, setWsUrl] = useState("");
  const [pageHost, setPageHost] = useState("");
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    setApiBaseUrl(getApiBaseUrl());
    setWsUrl(getApiWebSocketUrl("/api/sensorlog/ws"));
    setPageHost(window.location.host);
  }, []);

  const addEvent = useCallback((event: Omit<WsEvent, "id" | "timestamp">) => {
    setEvents((current) => [{ ...event, id: crypto.randomUUID(), timestamp: Date.now() }, ...current].slice(0, 30));
  }, []);

  const refresh = useCallback(async () => {
    if (!apiBaseUrl) return;
    try {
      const response = await fetch(`${apiBaseUrl}/api/sensorlog/debug`, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setDebug((await response.json()) as DebugPayload);
      setStatusError("");
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : "Debug fetch failed.");
    }
  }, [apiBaseUrl]);

  const runSelfTest = async () => {
    if (!apiBaseUrl) return;
    setSelfTestStatus("Sending loopback sample...");
    try {
      const response = await fetch(`${apiBaseUrl}/api/sensorlog/self-test`, { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      setSelfTestStatus(`Loopback sent. Expected sample ${payload.expectedSample}.`);
      window.setTimeout(() => void refresh(), 350);
    } catch (error) {
      setSelfTestStatus(error instanceof Error ? error.message : "Loopback failed.");
    }
  };

  const copySnapshot = async () => {
    await navigator.clipboard.writeText(JSON.stringify({ apiBaseUrl, wsUrl, debug, events }, null, 2));
  };

  useEffect(() => {
    if (!apiBaseUrl) return;
    void refresh();
    const timer = window.setInterval(refresh, 1500);
    return () => window.clearInterval(timer);
  }, [apiBaseUrl, refresh]);

  useEffect(() => {
    if (!wsUrl) return;
    let reconnectTimer: number | undefined;
    let closed = false;

    const connect = () => {
      if (closed) return;
      const socket = new WebSocket(wsUrl);
      socketRef.current = socket;
      socket.onopen = () => {
        setWsConnected(true);
        addEvent({ kind: "open", message: "WebSocket connected." });
      };
      socket.onmessage = (message) => {
        const sample = JSON.parse(message.data) as SensorLogSample;
        addEvent({ kind: "sample", message: `Sample ${sample.sample ?? "unknown"} from ${sample.source.ip}:${sample.source.port}`, sample });
      };
      socket.onerror = () => {
        setWsConnected(false);
        addEvent({ kind: "error", message: "WebSocket error." });
      };
      socket.onclose = () => {
        setWsConnected(false);
        addEvent({ kind: "close", message: "WebSocket closed. Reconnecting..." });
        if (!closed) reconnectTimer = window.setTimeout(connect, 1200);
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      socketRef.current?.close();
    };
  }, [addEvent, wsUrl]);

  const status = debug?.status;
  const latest = debug?.latest;
  const packetOk = status ? status.packetCount > 0 : null;
  const sampleOk = status ? status.sampleCount > 0 : null;
  const listenerOk = status ? status.enabled && !status.error : null;

  return (
    <main className="min-h-dvh bg-scanner-ink px-4 py-5 text-white">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <header className="flex flex-col gap-3 border-b border-white/10 pb-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-scanner-lime">
              <RadioTower size={15} /> Temporary SensorLog Debug
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-normal">Live relay console</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void refresh()} className="flex items-center gap-2 rounded-md border border-white/10 bg-white/10 px-3 py-2 text-sm font-black">
              <RefreshCw size={16} /> Refresh
            </button>
            <button type="button" onClick={runSelfTest} className="flex items-center gap-2 rounded-md bg-cyan-300 px-3 py-2 text-sm font-black text-slate-950">
              <Play size={16} /> Self-test
            </button>
            <button type="button" onClick={copySnapshot} className="flex items-center gap-2 rounded-md border border-white/10 bg-white/10 px-3 py-2 text-sm font-black">
              <Clipboard size={16} /> Copy
            </button>
          </div>
        </header>

        <section className="grid gap-3 lg:grid-cols-4">
          <Field label="Backend URL" value={apiBaseUrl || "detecting"} tone={statusError ? "bad" : apiBaseUrl ? "good" : "warn"} />
          <Field label="WebSocket URL" value={wsUrl || "detecting"} tone={wsConnected ? "good" : "warn"} />
          <Field label="UDP target" value={status ? `${status.udpHost}:${status.udpPort}` : "loading"} tone={statusTone(listenerOk)} />
          <Field label="Page host" value={pageHost || "detecting"} />
        </section>

        {statusError ? <p className="rounded-md border border-rose-200/45 bg-rose-400/12 p-3 text-sm font-bold text-rose-50">Backend debug fetch failed: {statusError}</p> : null}
        {selfTestStatus ? <p className="rounded-md border border-cyan-100/20 bg-cyan-300/10 p-3 text-sm font-bold text-cyan-50">{selfTestStatus}</p> : null}

        <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-lg border border-white/10 bg-slate-950/72 p-4">
            <h2 className="flex items-center gap-2 text-lg font-black">
              <Server size={18} /> Backend Status
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3">
              <Field label="Listener" value={status?.enabled} tone={statusTone(listenerOk)} />
              <Field label="Error" value={status?.error} tone={status?.error ? "bad" : "good"} />
              <Field label="Packets" value={status?.packetCount} tone={statusTone(packetOk)} />
              <Field label="Samples" value={status?.sampleCount} tone={statusTone(sampleOk)} />
              <Field label="Bytes" value={status?.byteCount} />
              <Field label="Parse errors" value={status?.parseErrorCount} tone={status?.parseErrorCount ? "warn" : "good"} />
              <Field label="Buffered bytes" value={status?.bufferedBytes} tone={status?.bufferedBytes ? "warn" : "neutral"} />
              <Field label="Subscribers" value={status?.subscriberCount} />
              <Field label="Last packet" value={status?.lastPacketSource ? `${status.lastPacketSource.ip}:${status.lastPacketSource.port}` : null} tone={status?.lastPacketSource ? "good" : "warn"} />
            </dl>
          </div>

          <div className="rounded-lg border border-white/10 bg-slate-950/72 p-4">
            <h2 className="flex items-center gap-2 text-lg font-black">
              <Wifi size={18} /> Expected Setup
            </h2>
            <dl className="mt-3 grid gap-2">
              <Field label="SensorLog send target" value={debug?.expected.sensorLogTarget ?? "loading"} />
              <Field label="Backend from phone" value={debug?.expected.backendHttp ?? "loading"} />
              <Field label="WebSocket path" value={debug?.expected.webSocketPath ?? "loading"} />
            </dl>
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-slate-950/72 p-4">
            <h2 className="flex items-center gap-2 text-lg font-black">
              <Activity size={18} /> Latest Sample
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <Field label="Sample" value={latest?.sample} tone={latest ? "good" : "warn"} />
              <Field label="Source" value={latest ? `${latest.source.ip}:${latest.source.port}` : null} />
              <Field label="Lat" value={latest?.location.lat} />
              <Field label="Lon" value={latest?.location.lon} />
              <Field label="Heading" value={latest?.orientation.heading} />
              <Field label="True heading" value={latest?.orientation.trueHeading} />
              <Field label="Roll" value={latest?.orientation.roll} />
              <Field label="Pitch" value={latest?.orientation.pitch} />
              <Field label="Yaw" value={latest?.orientation.yaw} />
              <Field label="Battery" value={latest?.battery.level} />
            </dl>
          </div>

          <div className="rounded-lg border border-white/10 bg-slate-950/72 p-4">
            <h2 className="flex items-center gap-2 text-lg font-black">
              {wsConnected ? <CheckCircle2 size={18} className="text-lime-200" /> : <XCircle size={18} className="text-amber-200" />} WebSocket Events
            </h2>
            <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto">
              {events.length === 0 ? <p className="rounded-md bg-white/[0.06] p-3 text-sm text-cyan-50/70">No WebSocket events yet.</p> : null}
              {events.map((event) => (
                <article key={event.id} className="rounded-md border border-white/10 bg-white/[0.06] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-black uppercase text-cyan-100">{event.kind}</p>
                    <time className="text-[11px] text-cyan-50/55">{new Date(event.timestamp).toLocaleTimeString()}</time>
                  </div>
                  <p className="mt-1 text-sm font-bold">{event.message}</p>
                  {event.sample ? <p className="mt-1 text-xs text-cyan-50/70">heading {valueText(event.sample.orientation.heading)} / lat {valueText(event.sample.location.lat)} / lon {valueText(event.sample.location.lon)}</p> : null}
                </article>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
