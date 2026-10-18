import { Suspense } from "react";
import QuotationsSection from "../../components/crm/QuotationsSection";
import { QuotationsSkeleton } from "../../components/crm/QuotationsWorkspace";

export default function Page() {
  return (
    <Suspense fallback={<QuotationsSkeleton />}>
      <QuotationsSection />
    </Suspense>
  );
}
