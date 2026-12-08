import type { DetailPageData } from "@/lib/site-data";
import { InformationPage } from "./information-page";
import { FounderExperience } from "./founder-experience";
import { LegalExperience } from "./legal-experience";
import { StatusExperience } from "./detail-status-experience";
import { PressKitExperience } from "./press-kit-experience";
import { EcosystemCapabilityRegister } from "./ecosystem-capability-register";
import { SecurityIntelligenceExperience } from "./security-intelligence-experience";

export function DetailPage({ page }: { page: DetailPageData }) {
  if (page.path === "company/about") {
    return <main id="main-content"><FounderExperience /></main>;
  }

  let specialized = null;
  if (page.path === "ecosystems") {
    specialized = <EcosystemCapabilityRegister />;
  } else if (page.path === "platform/intelligence") {
    specialized = <SecurityIntelligenceExperience />;
  } else if (page.path === "company/press-kit") {
    specialized = <PressKitExperience />;
  } else if (page.path === "status") {
    specialized = <StatusExperience />;
  } else if (page.kind === "legal") {
    specialized = <LegalExperience path={page.path} />;
  }

  return <>
    <InformationPage page={page} showOverview={page.path !== "ecosystems"} />
    {specialized}
  </>;
}
