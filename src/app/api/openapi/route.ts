import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Served spec — keep in sync with the repo-root openapi.json.
const spec = {
  "openapi": "3.1.0",
  "info": {
    "title": "CyberCurator API",
    "version": "1.0.0",
    "description": "Curation engine + blog management API. Public: GET /health and GET /feeds (minimal fields). Everything else requires admin auth: a signed session cookie (POST /auth with ADMIN_TOKEN) or an Authorization: Bearer <ADMIN_TOKEN> header. GET /run additionally accepts Bearer <CRON_SECRET> for Vercel Cron."
  },
  "servers": [
    {
      "url": "/api"
    }
  ],
  "components": {
    "securitySchemes": {
      "adminBearer": {
        "type": "http",
        "scheme": "bearer",
        "description": "ADMIN_TOKEN"
      },
      "cronBearer": {
        "type": "http",
        "scheme": "bearer",
        "description": "CRON_SECRET (Vercel Cron)"
      },
      "adminCookie": {
        "type": "apiKey",
        "in": "cookie",
        "name": "cc_admin",
        "description": "Signed 24h session minted by POST /auth"
      }
    }
  },
  "paths": {
    "/health": {
      "get": {
        "summary": "Liveness and readiness (public)",
        "security": [],
        "responses": {
          "200": {
            "description": "Healthy"
          },
          "503": {
            "description": "Unhealthy"
          }
        }
      }
    },
    "/auth": {
      "post": {
        "summary": "Exchange ADMIN_TOKEN for a signed session cookie (rate-limited)",
        "responses": {
          "200": {
            "description": "Session cookie set"
          },
          "401": {
            "description": "Invalid token"
          },
          "429": {
            "description": "Too many attempts"
          }
        }
      },
      "delete": {
        "summary": "Log out (clear session cookie)",
        "responses": {
          "200": {
            "description": "Logged out"
          },
          "401": {
            "description": "Not authenticated"
          }
        }
      }
    },
    "/feeds": {
      "get": {
        "summary": "List feeds (public minimal fields; full rows when authed)",
        "responses": {
          "200": {
            "description": "Feeds"
          }
        }
      },
      "post": {
        "summary": "Create or update a feed (admin)",
        "security": [
          {
            "adminBearer": []
          },
          {
            "adminCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "Feed"
          },
          "400": {
            "description": "Invalid URL"
          },
          "401": {
            "description": "Not authenticated"
          }
        }
      }
    },
    "/feeds/{id}": {
      "patch": {
        "summary": "Update a feed (admin)",
        "responses": {
          "200": {
            "description": "Updated feed"
          },
          "404": {
            "description": "Not found"
          }
        }
      },
      "delete": {
        "summary": "Delete a feed (admin, cascades posts/runs)",
        "responses": {
          "200": {
            "description": "Deleted"
          }
        }
      }
    },
    "/feeds/{id}/run": {
      "post": {
        "summary": "Run one feed now (admin)",
        "responses": {
          "200": {
            "description": "Run summary"
          },
          "404": {
            "description": "Not found, inactive, or already running"
          }
        }
      }
    },
    "/run": {
      "get": {
        "summary": "Run all due feeds (Vercel Cron via CRON_SECRET, or admin)",
        "security": [
          {
            "cronBearer": []
          },
          {
            "adminBearer": []
          }
        ],
        "responses": {
          "200": {
            "description": "Run summaries"
          },
          "401": {
            "description": "Authentication required"
          }
        }
      },
      "post": {
        "summary": "Run one feed {feedId} or all due feeds (admin)",
        "responses": {
          "200": {
            "description": "Run summary or summaries"
          },
          "401": {
            "description": "Authentication required"
          }
        }
      }
    },
    "/posts": {
      "get": {
        "summary": "List posts with status/feed/search filters (admin)",
        "parameters": [
          {
            "name": "status",
            "in": "query",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "limit",
            "in": "query",
            "schema": {
              "type": "integer"
            }
          },
          {
            "name": "offset",
            "in": "query",
            "schema": {
              "type": "integer"
            }
          },
          {
            "name": "feed_id",
            "in": "query",
            "schema": {
              "type": "integer"
            }
          },
          {
            "name": "q",
            "in": "query",
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Posts"
          }
        }
      },
      "post": {
        "summary": "Ingest a one-off article by URL (admin)",
        "responses": {
          "201": {
            "description": "Post"
          },
          "400": {
            "description": "Invalid URL"
          }
        }
      }
    },
    "/posts/{id}": {
      "patch": {
        "summary": "Publish, discard, or retry a post (admin)",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "action": {
                    "type": "string",
                    "enum": [
                      "publish",
                      "discard",
                      "retry"
                    ]
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "Done"
          },
          "400": {
            "description": "Unknown action"
          }
        }
      }
    },
    "/settings": {
      "get": {
        "summary": "Get settings with secrets redacted (admin). Add ?probe=1 for live provider pings.",
        "responses": {
          "200": {
            "description": "Settings"
          }
        }
      },
      "put": {
        "summary": "Partially update settings (admin). Only provided keys are written.",
        "responses": {
          "200": {
            "description": "Updated settings"
          },
          "400": {
            "description": "Invalid enum value"
          }
        }
      },
      "post": {
        "summary": "Legacy alias: wipe all stored settings (admin)"
      }
    },
    "/settings/reset": {
      "post": {
        "summary": "Delete all stored settings; env/defaults take over (admin)",
        "responses": {
          "200": {
            "description": "Settings reset to defaults"
          }
        }
      }
    },
    "/providers": {
      "get": {
        "summary": "Live reachability probe of every AI gateway (admin)",
        "responses": {
          "200": {
            "description": "Provider statuses"
          }
        }
      }
    },
    "/providers/stats": {
      "get": {
        "summary": "Per-provider success/latency stats (admin). window=minutes, max 43200 (30d).",
        "parameters": [
          {
            "name": "window",
            "in": "query",
            "schema": {
              "type": "integer",
              "default": 60
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Stats"
          }
        }
      }
    }
  }
};

export async function GET() {
  return NextResponse.json(spec, { headers: { "Cache-Control": "public, max-age=300" } });
}
