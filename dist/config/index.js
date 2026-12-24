"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _a, _b, _c, _d, _e, _f, _g, _h;
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
dotenv_1.default.config({ path: path_1.default.join(process.cwd(), ".env") });
const parsedResetMinutes = Number(process.env.DEMO_RESET_INTERVAL_MINUTES);
const parsedPublicChatBudget = Number(process.env.PUBLIC_CHAT_DAILY_BUDGET_USD);
const parsedClaudeInputPrice = Number(process.env.CLAUDE_INPUT_USD_PER_MTOK);
const parsedClaudeOutputPrice = Number(process.env.CLAUDE_OUTPUT_USD_PER_MTOK);
const resolveDemoMode = () => {
    if (process.env.DEMO_MODE === "true")
        return true;
    if (process.env.DEMO_MODE === "false")
        return false;
    return process.env.NODE_ENV === "production";
};
const parseOriginList = (...rawValues) => {
    const origins = new Set();
    for (const raw of rawValues) {
        if (!raw)
            continue;
        for (const entry of raw.split(",")) {
            const cleaned = entry.trim().replace(/\/+$/, "");
            if (cleaned) {
                origins.add(cleaned);
            }
        }
    }
    return Array.from(origins);
};
exports.default = {
    env: process.env.NODE_ENV,
    frontend: (_a = process.env.FRONTEND) === null || _a === void 0 ? void 0 : _a.trim().replace(/\/+$/, ""),
    corsOrigins: parseOriginList(process.env.FRONTEND, process.env.CORS_ORIGINS),
    allowVercelPreviews: process.env.ALLOW_VERCEL_PREVIEWS === "true",
    port: process.env.PORT,
    databaseUrl: process.env.DATABASE_URL,
    bcrypt_salt: process.env.BCRYPT_SALT,
    jwt_secret: process.env.JWT_SECRET,
    demoMode: resolveDemoMode(),
    demoResetIntervalMinutes: Number.isFinite(parsedResetMinutes) && parsedResetMinutes > 0
        ? parsedResetMinutes
        : 30,
    ownerBypassKey: ((_b = process.env.OWNER_BYPASS_KEY) === null || _b === void 0 ? void 0 : _b.trim()) || "",
    cronSecret: ((_c = process.env.CRON_SECRET) === null || _c === void 0 ? void 0 : _c.trim()) || "",
    smtp: {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 465,
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
        from: process.env.MAIL_FROM || "no-reply@edudrop.org",
    },
    gemini: {
        apiKey: ((_d = process.env.GEMINI_API_KEY) === null || _d === void 0 ? void 0 : _d.trim()) || "",
        model: ((_e = process.env.GEMINI_MODEL) === null || _e === void 0 ? void 0 : _e.trim()) || "gemini-3.5-flash-lite",
    },
    publicChat: {
        enabled: process.env.PUBLIC_CHAT_ENABLED === "true",
        provider: ((_f = process.env.PUBLIC_CHAT_PROVIDER) === null || _f === void 0 ? void 0 : _f.trim().toLowerCase()) === "claude"
            ? "claude"
            : "mock",
        anthropicApiKey: ((_g = process.env.ANTHROPIC_API_KEY) === null || _g === void 0 ? void 0 : _g.trim()) || "",
        claudeModel: ((_h = process.env.CLAUDE_MODEL) === null || _h === void 0 ? void 0 : _h.trim()) || "claude-haiku-5-5",
        claudePricing: {
            inputUsdPerMillionTokens: Number.isFinite(parsedClaudeInputPrice) && parsedClaudeInputPrice >= 0
                ? parsedClaudeInputPrice
                : 0.1,
            outputUsdPerMillionTokens: Number.isFinite(parsedClaudeOutputPrice) &&
                parsedClaudeOutputPrice >= 0
                ? parsedClaudeOutputPrice
                : 0.5,
        },
        dailyBudgetUsd: Number.isFinite(parsedPublicChatBudget) && parsedPublicChatBudget > 0
            ? parsedPublicChatBudget
            : 0.5,
        allowMockInProduction: process.env.PUBLIC_CHAT_ALLOW_MOCK_IN_PRODUCTION === "true",
    },
};
