"use client";

import { useCallback, useState } from "react";
import type { DebugEvent, DebugEventLevel } from "@/types";

const maxEvents = 200;

export function useDebugEvents() {
  const [events, setEvents] = useState<DebugEvent[]>([]);

  const addEvent = useCallback((source: string, message: string, level: DebugEventLevel = "info", data?: Record<string, unknown>) => {
    const event: DebugEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      source,
      level,
      message,
      data
    };
    setEvents((current) => [event, ...current].slice(0, maxEvents));
  }, []);

  const clearEvents = useCallback(() => setEvents([]), []);

  return { events, addEvent, clearEvents };
}
