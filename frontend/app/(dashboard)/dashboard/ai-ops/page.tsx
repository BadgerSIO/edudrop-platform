import type { Metadata } from "next";
import AdminAiOpsWorkspace from "@/app/sharedComponents/ai/AdminAiOpsWorkspace";

export const metadata: Metadata = {
  title: "AI Ops | EduDrop Admin Console",
  description:
    "Monitor AI runs, token usage, feedback, bursar intake activity, and audit events, and ask the read-only Admin Copilot for platform operations briefs.",
};

const AdminAiOpsPage = () => {
  return <AdminAiOpsWorkspace />;
};

export default AdminAiOpsPage;
