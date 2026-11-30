"use server";
import { prisma } from "@/lib/db";
import { audit, requirePermission } from "@/lib/auth";
import { done, fail, str } from "@/lib/admin-helpers";
import { restoreBackup, saveSnapshot, unpackBackup } from "@/lib/backup";

const BACK = "/admin/backup";
const MAX_UPLOAD = 60 * 1024 * 1024;

function confirmed(f: FormData) {
  if (str(f, "confirm", 20).toUpperCase() !== "RESTORE") fail(null, 'Type RESTORE in the box to confirm.', BACK);
}

export async function makeSnapshotAction(f: FormData) {
  const user = await requirePermission("backup");
  const snap = await saveSnapshot("manual", user.name, str(f, "note", 200) || undefined);
  await audit(user.id, "create", "Backup", snap.id, { bytes: snap.size });
  done(BACK, "Backup saved");
}

export async function deleteSnapshotAction(f: FormData) {
  const user = await requirePermission("backup");
  const id = str(f, "id", 40);
  await prisma.backupSnapshot.delete({ where: { id } }).catch(() => null);
  await audit(user.id, "delete", "Backup", id);
  done(BACK, "Backup deleted");
}

async function restore(user: { id: string; name: string; sessionId: string | null; sessionVersion: number }, bytes: Buffer, from: string) {
  let backup;
  try { backup = unpackBackup(bytes); } catch (e) { fail(null, (e as Error).message, BACK); }
  // A copy of the data as it is now, so this restore can itself be undone.
  await saveSnapshot("before-restore", user.name, `Before restoring ${from}`);
  try {
    await restoreBackup(backup);
  } catch (e) {
    console.error("restore failed", e);
    fail(null, "The restore failed and nothing was changed. The backup may be from an older version of the system.", BACK);
  }
  // Keep the person who restored signed in, if their account is in the backup. Everyone else signs in again.
  const stillHere = await prisma.user.updateMany({ where: { id: user.id }, data: { sessionId: user.sessionId, sessionVersion: user.sessionVersion } });
  await audit(stillHere.count ? user.id : null, "restore", "Backup", undefined, { from, createdAt: backup.createdAt });
  done(BACK, `Restored ${from}. A copy of the data from just before is saved below, in case you need to undo this.`);
}

export async function restoreSnapshotAction(f: FormData) {
  const user = await requirePermission("backup");
  confirmed(f);
  const snap = await prisma.backupSnapshot.findUnique({ where: { id: str(f, "id", 40) } });
  if (!snap) fail(null, "That backup no longer exists.", BACK);
  await restore(user, Buffer.from(snap.data), `the backup from ${snap.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC`);
}

export async function restoreUploadAction(f: FormData) {
  const user = await requirePermission("backup");
  confirmed(f);
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) fail(null, "Choose a backup file to restore.", BACK);
  if (file.size > MAX_UPLOAD) fail(null, "That file is too large (over 60 MB).", BACK);
  await restore(user, Buffer.from(await file.arrayBuffer()), `the file ${file.name}`);
}
