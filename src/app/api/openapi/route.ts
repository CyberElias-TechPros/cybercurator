import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "CyberCurator API",
      version: "1.0.0",
      description: "Curation engine + blog management API. Read routes are public; mutation routes require admin cookie.",
    },
    servers: [{ url: "/api" }],
    paths: {
      "/health": { get: { summary: "Liveness and readiness check", responses: { "200": { description: "Healthy" } } } },
      "/feeds": { get: { summary: "List feeds" }, post: { summary: "Add feed" } },
      "/posts": { get: { summary: "List posts" }, post: { summary: "Ingest one-off article" } },
      "/settings": { get: { summary: "Get settings" }, put: { summary: "Update settings" } },
      "/providers": { get: { summary: "Check AI provider liveness" } },
    },
  };
  return NextResponse.json(spec, { headers: { "Cache-Control": "public, max-age=300" } });
}
