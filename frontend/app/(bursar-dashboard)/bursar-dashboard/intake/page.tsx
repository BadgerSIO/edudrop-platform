import type { Metadata } from "next";
import BursarIntakeWorkspace from "@/app/sharedComponents/ai/BursarIntakeWorkspace";

export const metadata: Metadata = {
  title: "AI Intake | EduDrop Bursar Portal",
  description:
    "Upload a supply request, let the Intake Agent extract items and match the active catalog, then review and approve a campus-scoped draft.",
};

const BursarIntakePage = () => {
  return <BursarIntakeWorkspace />;
};

export default BursarIntakePage;
