import type { Metadata } from "next";
import AgentWorkspace from "@/app/sharedComponents/ai/AgentWorkspace";

export const metadata: Metadata = {
  title: "AI Copilot | EduDrop Donor Portal",
  description:
    "Ask EduDrop Copilot where to give next or review your verified giving impact with live campus data and catalog-backed recommendations.",
};

const DonorCopilotPage = () => {
  return <AgentWorkspace />;
};

export default DonorCopilotPage;
