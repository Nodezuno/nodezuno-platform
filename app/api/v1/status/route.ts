import { listPublicStatus } from "@/lib/server/database";
import { deriveOverallStatus } from "@/lib/server/status";
import {
  apiJson,
  requestIdFor,
  responseFromError,
} from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    const { services: storedServices, incidents } = await listPublicStatus();
    const generatedAt = new Date();
    const updatedAt = generatedAt.getTime();
    const services = storedServices
      .filter((service) => service.slug === "website")
      .map((service) => {
      if (service.slug === "website") {
        return {
            ...service,
            state: "operational" as const,
            description:
              "The public cybersecurity website responded to this availability check. No customer enquiry or response channel is monitored by this status service.",
            updatedAt,
          };
      }
      return service;
      });
    const overall = deriveOverallStatus(services, incidents);

    return apiJson(
      {
        data: {
          overall,
          services,
          incidents,
          generatedAt: generatedAt.toISOString(),
          disclaimer:
            "This endpoint reports current public website status. It is not historical uptime, an engagement SLA, blockchain health, or evidence that customer systems are secure.",
        },
        requestId,
      },
      {
        requestId,
        cacheControl:
          "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
      },
    );
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
