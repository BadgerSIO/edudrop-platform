"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mapProviderError = exports.isAbortLikeError = exports.PublicChatError = void 0;
class PublicChatError extends Error {
    constructor(code, message, options = {}) {
        var _a, _b, _c;
        super(message);
        this.name = "PublicChatError";
        this.code = code;
        this.retryable = (_a = options.retryable) !== null && _a !== void 0 ? _a : false;
        this.httpStatus = (_b = options.httpStatus) !== null && _b !== void 0 ? _b : 502;
        this.runStatus = (_c = options.runStatus) !== null && _c !== void 0 ? _c : "error";
    }
}
exports.PublicChatError = PublicChatError;
function isAbortLikeError(error) {
    if (!error || typeof error !== "object")
        return false;
    const name = String(error.name || "");
    const code = String(error.code || "");
    return (name === "AbortError" ||
        name === "APIUserAbortError" ||
        code === "ABORT_ERR" ||
        /aborted|abort/i.test(String(error.message || "")));
}
exports.isAbortLikeError = isAbortLikeError;
function mapProviderError(error) {
    if (error instanceof PublicChatError)
        return error;
    const status = Number((error === null || error === void 0 ? void 0 : error.status) || 0);
    const providerMessage = String((error === null || error === void 0 ? void 0 : error.message) || "");
    if (status === 429) {
        return new PublicChatError("RATE_LIMITED", "The assistant is handling a lot of requests right now. Please wait a moment and try again.", { retryable: true, httpStatus: 429 });
    }
    if (status === 401 || status === 403) {
        return new PublicChatError("AUTH_FAILED", "The assistant is not configured correctly on this server. Please try again later.", { retryable: false, httpStatus: 503 });
    }
    if (status === 400 || status === 404 || status === 413 || status === 422) {
        return new PublicChatError("BAD_REQUEST", "The assistant could not process that request. Please try rephrasing your question.", { retryable: false, httpStatus: 400 });
    }
    if (status === 529 || status >= 500) {
        return new PublicChatError("PROVIDER_UNAVAILABLE", "The assistant is temporarily unavailable. Please try again shortly.", { retryable: true, httpStatus: 502 });
    }
    if (/timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND/i.test(providerMessage)) {
        return new PublicChatError("PROVIDER_UNAVAILABLE", "The assistant took too long to respond. Please try again.", { retryable: true, httpStatus: 502 });
    }
    return new PublicChatError("PROVIDER_ERROR", "The assistant could not complete the request. Please try again.", { retryable: true, httpStatus: 502 });
}
exports.mapProviderError = mapProviderError;
