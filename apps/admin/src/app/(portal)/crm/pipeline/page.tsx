"use client";

import PipelineSection from "../../components/crm/PipelineSection";
import { useRouter } from "next/navigation";

export default function Page() {
  const router = useRouter();
  return (
    <PipelineSection
      onNewLead={() => router.push("/crm/leads?action=new")}
      onStageLeads={(stage) =>
        router.push(`/crm/leads?stage=${encodeURIComponent(stage)}`)
      }
    />
  );
}
