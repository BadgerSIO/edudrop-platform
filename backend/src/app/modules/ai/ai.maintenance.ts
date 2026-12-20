import { AI_HARDENING } from "./ai.constants";
import { AiAuditLog, AiRun } from "./ai.models";

export interface AiMaintenanceSummary {
  deletedAuditLogs: number;
  finalizedStaleRuns: number;
}

export async function runAiMaintenance(): Promise<AiMaintenanceSummary> {
  const now = new Date();
  const auditCutoff = new Date(
    now.getTime() - AI_HARDENING.auditRetentionDays * 24 * 60 * 60 * 1000
  );
  const staleCutoff = new Date(
    now.getTime() - AI_HARDENING.staleRunThresholdMs
  );

  const [auditResult, staleResult] = await Promise.all([
    AiAuditLog.deleteMany({ createdAt: { $lt: auditCutoff } }),
    AiRun.updateMany(
      { status: "running", createdAt: { $lt: staleCutoff } },
      {
        $set: {
          status: "failed",
          errorCode: "AI_STALE_RUN",
          errorMessage:
            "The run did not finish before the server restarted or timed out.",
          completedAt: now,
        },
      }
    ),
  ]);

  return {
    deletedAuditLogs: Number(auditResult.deletedCount || 0),
    finalizedStaleRuns: Number(staleResult.modifiedCount || 0),
  };
}
