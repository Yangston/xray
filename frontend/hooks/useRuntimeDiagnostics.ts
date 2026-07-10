"use client";

import { useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/apiBase";
import type { RuntimeDiagnostics } from "@/types";

type NavigatorWithConnection = Navigator & {
  connection?: {
    effectiveType?: string;
    downlink?: number;
    rtt?: number;
    saveData?: boolean;
  };
};

function readRuntime(): RuntimeDiagnostics {
  const nav = navigator as NavigatorWithConnection;
  return {
    secureContext: window.isSecureContext,
    userAgent: navigator.userAgent,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    devicePixelRatio: window.devicePixelRatio,
    online: navigator.onLine,
    connection: {
      effectiveType: nav.connection?.effectiveType,
      downlink: nav.connection?.downlink,
      rtt: nav.connection?.rtt,
      saveData: nav.connection?.saveData
    },
    apiBaseUrl: getApiBaseUrl(),
    timestamp: Date.now()
  };
}

export function useRuntimeDiagnostics() {
  const [runtime, setRuntime] = useState<RuntimeDiagnostics | null>(null);

  useEffect(() => {
    const update = () => setRuntime(readRuntime());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return runtime;
}
