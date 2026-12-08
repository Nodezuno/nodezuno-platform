import type { DetailPageData } from "@/lib/site-data";
import { ContactPage, InformationPage } from "./information-page";
import { FounderExperience } from "./founder-experience";
import { LegalExperience } from "./legal-experience";
import { StatusExperience } from "./detail-status-experience";
import { ContactExperience, type SubmissionFormVariant } from "./detail-contact-experience";
import { NewsletterExperience } from "./detail-newsletter-experience";
import { PressKitExperience } from "./press-kit-experience";
import { EcosystemCapabilityRegister } from "./ecosystem-capability-register";

const formVariantByPath: Partial<Record<string, SubmissionFormVariant>> = {
  "company/contact": "general",
  "contact/sales": "general",
  "contact/press": "press",
  "company/careers": "career",
  "security/responsible-disclosure": "security",
};

export function DetailPage({ page }: { page: DetailPageData }) {
  if (page.path === "company/contact") {
    return <ContactPage><ContactExperience variant="general" compact /></ContactPage>;
  }
  if (page.path === "company/about") {
    return <main id="main-content"><FounderExperience /></main>;
  }

  let specialized = null;
  if (page.path === "ecosystems") {
    specialized = <EcosystemCapabilityRegister />;
  } else if (page.path === "company/press-kit") {
    specialized = <PressKitExperience />;
  } else if (page.path === "community/newsletter") {
    specialized = <NewsletterExperience />;
  } else if (page.path === "status") {
    specialized = <StatusExperience />;
  } else if (page.kind === "legal") {
    specialized = <LegalExperience path={page.path} />;
  } else if (formVariantByPath[page.path]) {
    specialized = <ContactExperience variant={formVariantByPath[page.path]!} />;
  }

  return (
    <InformationPage page={page} showOverview={page.path !== "ecosystems"}>
      {specialized}
    </InformationPage>
  );
}
