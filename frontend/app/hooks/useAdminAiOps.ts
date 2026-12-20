"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getCookie } from "@/app/utility/handleCookie";
import { SERVERURLAPI } from "@/lib/constants";
import type { AdminAiOpsOverview, AdminOpsRange } from "@/app/types/ai";

export interface UseAdminAiOpsResult {
  range: AdminOpsRange;
  setRange: (range: AdminOpsRange) => void;
  overview: AdminAiOpsOverview | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useAdminAiOps(): UseAdminAiOpsResult {
  const [range, setRange] = useState<AdminOpsRange>("30d");
  const [overview, setOverview] = useState<AdminAiOpsOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const requestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (targetRange: AdminOpsRange) => {
    const requestId = ++requestRef.current;
    if (mountedRef.current) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const jwt = await getCookie("jwt");
      if (!jwt) {
        throw new Error("Your session has expired. Sign in again to continue.");
      }
      const response = await fetch(
        `${SERVERURLAPI}/ai/admin/ops?range=${encodeURIComponent(targetRange)}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${jwt}` },
          cache: "no-store",
        }
      );
      let json: any = null;
      try {
        json = await response.json();
      } catch {
        json = null;
      }
      if (!response.ok || json?.success === false) {
        throw new Error(
          typeof json?.message === "string" && json.message.trim()
            ? json.message
            : "Could not load the AI operations overview."
        );
      }
      if (!mountedRef.current || requestId !== requestRef.current) return;
      setOverview(json.data as AdminAiOpsOverview);
      setError(null);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestRef.current) return;
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not load the AI operations overview."
      );
    } finally {
      if (mountedRef.current && requestId === requestRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [load, range]);

  const refresh = useCallback(async () => {
    await load(range);
  }, [load, range]);

  return {
    range,
    setRange,
    overview,
    isLoading,
    error,
    refresh,
  };
}
