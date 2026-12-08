import { apiJson, requestIdFor } from "@/lib/server/http";

function routeNotFound(request: Request): Response {
  const requestId = requestIdFor(request);
  return apiJson(
    {
      type: "https://nodezuno.com/problems/api_route_not_found",
      title: "API route not found.",
      status: 404,
      code: "api_route_not_found",
      requestId,
    },
    { requestId, status: 404 },
  );
}

export function GET(request: Request): Response {
  return routeNotFound(request);
}

export function POST(request: Request): Response {
  return routeNotFound(request);
}

export function PUT(request: Request): Response {
  return routeNotFound(request);
}

export function PATCH(request: Request): Response {
  return routeNotFound(request);
}

export function DELETE(request: Request): Response {
  return routeNotFound(request);
}

export function OPTIONS(request: Request): Response {
  return routeNotFound(request);
}
