"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runAiMaintenance = void 0;
const ai_constants_1 = require("./ai.constants");
const ai_models_1 = require("./ai.models");
function runAiMaintenance() {
    return __awaiter(this, void 0, void 0, function* () {
        const now = new Date();
        const auditCutoff = new Date(now.getTime() - ai_constants_1.AI_HARDENING.auditRetentionDays * 24 * 60 * 60 * 1000);
        const staleCutoff = new Date(now.getTime() - ai_constants_1.AI_HARDENING.staleRunThresholdMs);
        const [auditResult, staleResult] = yield Promise.all([
            ai_models_1.AiAuditLog.deleteMany({ createdAt: { $lt: auditCutoff } }),
            ai_models_1.AiRun.updateMany({ status: "running", createdAt: { $lt: staleCutoff } }, {
                $set: {
                    status: "failed",
                    errorCode: "AI_STALE_RUN",
                    errorMessage: "The run did not finish before the server restarted or timed out.",
                    completedAt: now,
                },
            }),
        ]);
        return {
            deletedAuditLogs: Number(auditResult.deletedCount || 0),
            finalizedStaleRuns: Number(staleResult.modifiedCount || 0),
        };
    });
}
exports.runAiMaintenance = runAiMaintenance;
