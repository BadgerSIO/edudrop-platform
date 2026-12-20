"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getCookie } from "@/app/utility/handleCookie";
import { SERVERURLAPI } from "@/lib/constants";
import {
  INTAKE_EXTRACTION_STAGES,
  validateIntakeFile,
} from "@/app/utility/intakeDraft";
import type {
  AiIntakeCatalogOption,
  AiIntakeDraft,
  AiIntakeDraftSummary,
  AiIntakeUpdatePayload,
} from "@/app/types/ai";

interface ApiResult<T> {
  ok: boolean;
  status?: number;
  data?: T;
  message?: string;
}

interface IntakeListData {
  drafts: AiIntakeDraftSummary[];
  catalog: AiIntakeCatalogOption[];
}

interface IntakeExtractData {
  draft: AiIntakeDraft;
  catalog: AiIntakeCatalogOption[];
}

const GENERIC_ERROR_MESSAGES = new Set([
  "Validation Error",
  "Something went wrong",
  "Error",
]);

function readErrorMessage(json: any, fallback: string): string {
  const message =
    typeof json?.message === "string" ? json.message.trim() : "";
  const details = Array.isArray(json?.errorMessage)
    ? Array.from(
        new Set(
          json.errorMessage
            .map((entry: any) =>
              typeof entry?.message === "string" ? entry.message.trim() : ""
            )
            .filter(Boolean)
        )
      )
    : [];

  if (message && !GENERIC_ERROR_MESSAGES.has(message)) return message;
  if (details.length > 0) {
    return details.slice(0, 2).join(" ");
  }
  return message || fallback;
}

async function intakeRequest<T>(
  path: string,
  init: RequestInit = {},
  fallbackError = "Something went wrong. Please try again."
): Promise<ApiResult<T>> {
  let jwt: string | undefined;
  try {
    jwt = await getCookie("jwt");
  } catch {
    jwt = undefined;
  }
  if (!jwt) {
    return {
      ok: false,
      status: 401,
      message: "Your session has expired. Sign in again to continue.",
    };
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${jwt}`);

  try {
    const response = await fetch(`${SERVERURLAPI}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });

    let json: any = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }

    if (!response.ok || json?.success === false) {
      return {
        ok: false,
        status: response.status,
        message: readErrorMessage(json, fallbackError),
      };
    }

    return {
      ok: true,
      status: response.status,
      data: json?.data as T,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      message:
        "Could not reach the EduDrop server. Check your connection and try again.",
    };
  }
}

function summaryFromDraft(draft: AiIntakeDraft): AiIntakeDraftSummary {
  return {
    id: draft.id,
    title: draft.title,
    status: draft.status,
    reference: draft.reference,
    documentType: draft.documentType,
    summary: draft.summary,
    sourceType: draft.source.type,
    sourceFileName: draft.source.fileName,
    schoolName: draft.school.name,
    schoolSlug: draft.school.slug,
    itemCount: draft.totals.itemCount,
    matchedItemCount: draft.totals.matchedItemCount,
    needsReviewCount: draft.totals.needsReviewCount,
    estimatedTotal: draft.totals.estimatedTotal,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
    approvedAt: draft.approvedAt,
  };
}

function upsertSummary(
  drafts: AiIntakeDraftSummary[],
  draft: AiIntakeDraft
): AiIntakeDraftSummary[] {
  const next = summaryFromDraft(draft);
  return [next, ...drafts.filter((entry) => entry.id !== draft.id)].sort(
    (a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export interface UseBursarIntakeResult {
  drafts: AiIntakeDraftSummary[];
  catalog: AiIntakeCatalogOption[];
  activeDraft: AiIntakeDraft | null;
  isLoadingList: boolean;
  listError: string | null;
  isLoadingDraft: boolean;
  isExtracting: boolean;
  extractionStage: number;
  extractionStages: readonly string[];
  extractError: string | null;
  isSaving: boolean;
  isApproving: boolean;
  actionError: string | null;
  loadList: () => Promise<void>;
  selectDraft: (id: string) => Promise<ApiResult<AiIntakeDraft>>;
  extractFromFile: (
    file: File,
    notes?: string
  ) => Promise<ApiResult<IntakeExtractData>>;
  extractFromText: (
    text: string,
    notes?: string
  ) => Promise<ApiResult<IntakeExtractData>>;
  saveDraft: (
    draftId: string,
    payload: AiIntakeUpdatePayload
  ) => Promise<ApiResult<AiIntakeDraft>>;
  approveDraft: (draftId: string) => Promise<ApiResult<AiIntakeDraft>>;
  clearActiveDraft: () => void;
  clearActionError: () => void;
  clearExtractError: () => void;
}

export function useBursarIntake(): UseBursarIntakeResult {
  const [drafts, setDrafts] = useState<AiIntakeDraftSummary[]>([]);
  const [catalog, setCatalog] = useState<AiIntakeCatalogOption[]>([]);
  const [activeDraft, setActiveDraft] = useState<AiIntakeDraft | null>(null);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [isLoadingDraft, setIsLoadingDraft] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionStage, setExtractionStage] = useState(0);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const listRequestRef = useRef(0);
  const draftRequestRef = useRef(0);
  const stageTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const extractingRef = useRef(false);
  const savingRef = useRef(false);
  const approvingRef = useRef(false);

  const stopStageTimer = useCallback(() => {
    if (stageTimerRef.current) {
      clearInterval(stageTimerRef.current);
      stageTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopStageTimer();
    };
  }, [stopStageTimer]);

  const loadList = useCallback(async () => {
    const requestId = ++listRequestRef.current;
    if (mountedRef.current) {
      setIsLoadingList(true);
      setListError(null);
    }
    const result = await intakeRequest<IntakeListData>(
      "/ai/bursar/intake",
      {},
      "Could not load your intake drafts."
    );
    if (!mountedRef.current || requestId !== listRequestRef.current) return;
    if (result.ok && result.data) {
      setDrafts(Array.isArray(result.data.drafts) ? result.data.drafts : []);
      setCatalog(Array.isArray(result.data.catalog) ? result.data.catalog : []);
      setListError(null);
    } else {
      setListError(result.message || "Could not load your intake drafts.");
    }
    setIsLoadingList(false);
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const selectDraft = useCallback(
    async (id: string): Promise<ApiResult<AiIntakeDraft>> => {
      const requestId = ++draftRequestRef.current;
      setIsLoadingDraft(true);
      setActionError(null);
      const result = await intakeRequest<AiIntakeDraft>(
        `/ai/bursar/intake/${encodeURIComponent(id)}`,
        {},
        "Could not open that draft."
      );
      if (!mountedRef.current || requestId !== draftRequestRef.current) {
        return result;
      }
      setIsLoadingDraft(false);
      if (result.ok && result.data) {
        setActiveDraft(result.data);
      } else {
        setActionError(result.message || "Could not open that draft.");
      }
      return result;
    },
    []
  );

  const runExtraction = useCallback(
    async (
      request: () => Promise<ApiResult<IntakeExtractData>>
    ): Promise<ApiResult<IntakeExtractData>> => {
      if (extractingRef.current) {
        return {
          ok: false,
          message: "An extraction is already running. Please wait for it to finish.",
        };
      }
      extractingRef.current = true;
      setIsExtracting(true);
      setExtractionStage(0);
      setExtractError(null);
      setActionError(null);
      stopStageTimer();
      stageTimerRef.current = setInterval(() => {
        setExtractionStage((previous) =>
          Math.min(previous + 1, INTAKE_EXTRACTION_STAGES.length - 1)
        );
      }, 2600);

      try {
        const result = await request();
        if (!mountedRef.current) return result;

        if (result.ok && result.data?.draft) {
          const { draft, catalog: nextCatalog } = result.data;
          draftRequestRef.current += 1;
          setActiveDraft(draft);
          if (Array.isArray(nextCatalog) && nextCatalog.length > 0) {
            setCatalog(nextCatalog);
          }
          setDrafts((previous) => upsertSummary(previous, draft));
          setExtractError(null);
        } else {
          setExtractError(
            result.message ||
              "Could not extract a draft from that request. Please try again."
          );
        }
        return result;
      } finally {
        stopStageTimer();
        extractingRef.current = false;
        if (mountedRef.current) {
          setIsExtracting(false);
        }
      }
    },
    [stopStageTimer]
  );

  const extractFromFile = useCallback(
    async (file: File, notes = ""): Promise<ApiResult<IntakeExtractData>> => {
      const fileError = validateIntakeFile(file);
      if (fileError) {
        if (mountedRef.current) setExtractError(fileError);
        return { ok: false, status: 400, message: fileError };
      }
      return runExtraction(() => {
        const formData = new FormData();
        formData.append("document", file);
        if (notes.trim()) formData.append("notes", notes.trim());
        return intakeRequest<IntakeExtractData>(
          "/ai/bursar/intake/extract",
          { method: "POST", body: formData },
          "Could not extract a draft from that document."
        );
      });
    },
    [runExtraction]
  );

  const extractFromText = useCallback(
    async (text: string, notes = ""): Promise<ApiResult<IntakeExtractData>> => {
      const trimmed = text.trim();
      if (!trimmed) {
        const message = "Paste a supply list first.";
        if (mountedRef.current) setExtractError(message);
        return { ok: false, status: 400, message };
      }
      return runExtraction(() =>
        intakeRequest<IntakeExtractData>(
          "/ai/bursar/intake/extract",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: trimmed, notes: notes.trim() }),
          },
          "Could not extract a draft from that list."
        )
      );
    },
    [runExtraction]
  );

  const saveDraft = useCallback(
    async (
      draftId: string,
      payload: AiIntakeUpdatePayload
    ): Promise<ApiResult<AiIntakeDraft>> => {
      if (savingRef.current) {
        return {
          ok: false,
          message: "The draft is already being saved.",
        };
      }
      savingRef.current = true;
      setIsSaving(true);
      setActionError(null);
      try {
        const result = await intakeRequest<AiIntakeDraft>(
          `/ai/bursar/intake/${encodeURIComponent(draftId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
          "Could not save this draft."
        );
        if (!mountedRef.current) return result;
        if (result.ok && result.data) {
          const saved = result.data;
          setActiveDraft((previous) =>
            previous && previous.id === saved.id ? saved : previous
          );
          setDrafts((previous) => upsertSummary(previous, saved));
        } else {
          setActionError(result.message || "Could not save this draft.");
        }
        return result;
      } finally {
        savingRef.current = false;
        if (mountedRef.current) setIsSaving(false);
      }
    },
    []
  );

  const approveDraft = useCallback(
    async (draftId: string): Promise<ApiResult<AiIntakeDraft>> => {
      if (approvingRef.current) {
        return {
          ok: false,
          message: "This request is already being approved.",
        };
      }
      approvingRef.current = true;
      setIsApproving(true);
      setActionError(null);
      try {
        const result = await intakeRequest<AiIntakeDraft>(
          `/ai/bursar/intake/${encodeURIComponent(draftId)}/approve`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          },
          "Could not approve this request."
        );
        if (!mountedRef.current) return result;
        if (result.ok && result.data) {
          const approved = result.data;
          setActiveDraft((previous) =>
            previous && previous.id === approved.id ? approved : previous
          );
          setDrafts((previous) => upsertSummary(previous, approved));
        } else {
          setActionError(result.message || "Could not approve this request.");
        }
        return result;
      } finally {
        approvingRef.current = false;
        if (mountedRef.current) setIsApproving(false);
      }
    },
    []
  );

  const clearActiveDraft = useCallback(() => {
    draftRequestRef.current += 1;
    setActiveDraft(null);
    setActionError(null);
    setIsLoadingDraft(false);
  }, []);

  const clearActionError = useCallback(() => setActionError(null), []);
  const clearExtractError = useCallback(() => setExtractError(null), []);

  return {
    drafts,
    catalog,
    activeDraft,
    isLoadingList,
    listError,
    isLoadingDraft,
    isExtracting,
    extractionStage,
    extractionStages: INTAKE_EXTRACTION_STAGES,
    extractError,
    isSaving,
    isApproving,
    actionError,
    loadList,
    selectDraft,
    extractFromFile,
    extractFromText,
    saveDraft,
    approveDraft,
    clearActiveDraft,
    clearActionError,
    clearExtractError,
  };
}
