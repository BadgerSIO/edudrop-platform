export class PublicChatError extends Error {
  code: string;
  retryable: boolean;
  httpStatus: number;
  runStatus: "completed" | "canceled" | "error" | "blocked";

  constructor(
    code: string,
    message: string,
    options: {
      retryable?: boolean;
      httpStatus?: number;
      runStatus?: "completed" | "canceled" | "error" | "blocked";
    } = {}
  ) {
    super(message);
    this.name = "PublicChatError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.httpStatus = options.httpStatus ?? 502;
    this.runStatus = options.runStatus ?? "error";
  }
}

export function isAbortLikeError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = String((error as any).name || "");
  const code = String((error as any).code || "");
  return (
    name === "AbortError" ||
    name === "APIUserAbortError" ||
    code === "ABORT_ERR" ||
    /aborted|abort/i.test(String((error as any).message || ""))
  );
}

export function mapProviderError(error: unknown): PublicChatError {
  if (error instanceof PublicChatError) return error;
  const status = Number((error as any)?.status || 0);
  const providerMessage = String((error as any)?.message || "");

  if (status === 429) {
    return new PublicChatError(
      "RATE_LIMITED",
      "The assistant is handling a lot of requests right now. Please wait a moment and try again.",
      { retryable: true, httpStatus: 429 }
    );
  }
  if (status === 401 || status === 403) {
    return new PublicChatError(
      "AUTH_FAILED",
      "The assistant is not configured correctly on this server. Please try again later.",
      { retryable: false, httpStatus: 503 }
    );
  }
  if (status === 400 || status === 404 || status === 413 || status === 422) {
    return new PublicChatError(
      "BAD_REQUEST",
      "The assistant could not process that request. Please try rephrasing your question.",
      { retryable: false, httpStatus: 400 }
    );
  }
  if (status === 529 || status >= 500) {
    return new PublicChatError(
      "PROVIDER_UNAVAILABLE",
      "The assistant is temporarily unavailable. Please try again shortly.",
      { retryable: true, httpStatus: 502 }
    );
  }
  if (
    /timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND/i.test(
      providerMessage
    )
  ) {
    return new PublicChatError(
      "PROVIDER_UNAVAILABLE",
      "The assistant took too long to respond. Please try again.",
      { retryable: true, httpStatus: 502 }
    );
  }
  return new PublicChatError(
    "PROVIDER_ERROR",
    "The assistant could not complete the request. Please try again.",
    { retryable: true, httpStatus: 502 }
  );
}
