import { NextResponse } from "next/server";
import { audit, getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { backupFileName, buildBackup, packBackup } from "@/lib/backup";

/** Downloads a backup: a fresh one (?images=1 to include uploaded photos) or a saved copy (?snapshot=ID). */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "backup")) return new NextResponse("Not allowed", { status: 403 });
  const url = new URL(req.url);
  const snapshotId = url.searchParams.get("snapshot");
  let body: Uint8Array;
  let name: string;
  if (snapshotId) {
    const snap = await prisma.backupSnapshot.findUnique({ where: { id: snapshotId } });
    if (!snap) return new NextResponse("Not found", { status: 404 });
    body = new Uint8Array(snap.data);
    name = backupFileName(snap.createdAt);
  } else {
    body = new Uint8Array(packBackup(await buildBackup(url.searchParams.get("images") === "1")));
    name = backupFileName();
  }
  await audit(user.id, "download", "Backup", snapshotId ?? undefined, { bytes: body.length });
  return new NextResponse(body as BodyInit, {
    headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
