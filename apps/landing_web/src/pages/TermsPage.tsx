import { termsAndConditions } from "@/content/legal";
import { LegalPage } from "./LegalPage";

export default function TermsPage() {
  return <LegalPage page="terms" document={termsAndConditions} other={{ to: "/privacy", label: "Privacy Policy" }} />;
}
