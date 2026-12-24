"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getCookie } from "@/app/utility/handleCookie";
import { SERVERURLAPI } from "@/lib/constants";
import type {
  PublicAssistantAdminOverview,
  PublicAssistantRange,
} from "@/app/types/publicAssistant";

export interface UsePublicChatAdminOpsResult {
  range: PublicAssistantRange;
  setRange: (range: PublicAssistantRange) => void;
  overview: PublicAssistantAdminOverview | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function usePublicChatAdminOps(): UsePublicChatAdminOpsResult {
  const [range, setRange] = useState<PublicAssistantRange>("30d");
  const [overview, setOverview] =
    useState<PublicAssistantAdminOverview | null>(null);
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

  const load = useCallback(async (targetRange: PublicAssistantRange) => {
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
        `${SERVERURLAPI}/public-chat/admin/overview?range=${encodeURIComponent(
          targetRange
        )}`,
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
            : "Could not load the Public Assistant overview."
        );
      }
      if (!mountedRef.current || requestId !== requestRef.current) return;
      setOverview(json.data as PublicAssistantAdminOverview);
      setError(null);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestRef.current) return;
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not load the Public Assistant overview."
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

export default usePublicChatAdminOps;
