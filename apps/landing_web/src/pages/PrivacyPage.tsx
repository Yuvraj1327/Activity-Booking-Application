import { privacyPolicy } from "@/content/legal";
import { LegalPage } from "./LegalPage";

export default function PrivacyPage() {
  return <LegalPage page="privacy" document={privacyPolicy} other={{ to: "/terms", label: "Terms & Conditions" }} />;
}
