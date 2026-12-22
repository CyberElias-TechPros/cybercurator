import { db } from "@/lib/db";
import { isAuthed, err, ok } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

// DELETE /api/errors (admin) — clear the server error log (error_events).
export async function DELETE(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  db().prepare("DELETE FROM error_events").run();
  return ok({ cleared: true });
}
