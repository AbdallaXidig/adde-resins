import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ROLE_DEFAULTS } from "@/lib/permissions";
import type { Role } from "@prisma/client";

// Whole-database backup and restore, without any outside service.
// A backup is gzip-compressed JSON of every table, in an order that respects foreign keys.

const FORMAT = "adde-backup";
const VERSION = 1;
const SKIP = new Set(["BackupSnapshot", "PasswordReset"]); // never back up the backups or reset links
const MEDIA = "MediaFile";
const KEEP_AUTO = 14; // daily copies kept
const KEEP_OTHER = 10; // manual and before-restore copies kept

type Model = (typeof Prisma.dmmf.datamodel.models)[number];
type Row = Record<string, unknown>;
export type BackupFile = {
  format: typeof FORMAT;
  version: number;
  createdAt: string;
  includesImages: boolean;
  counts: Record<string, number>;
  tables: Record<string, Row[]>;
};

/** Models in an order where every table comes after the tables it points to. */
function orderedModels(): Model[] {
  const models = Prisma.dmmf.datamodel.models.filter((m) => !SKIP.has(m.name));
  const byName = new Map(models.map((m) => [m.name, m]));
  const deps = (m: Model) => m.fields.filter((f) => f.kind === "object" && f.relationFromFields?.length && f.type !== m.name).map((f) => f.type);
  const out: Model[] = [];
  const seen = new Set<string>();
  const visit = (m: Model) => {
    if (seen.has(m.name)) return;
    seen.add(m.name);
    for (const d of deps(m)) { const dm = byName.get(d); if (dm) visit(dm); }
    out.push(m);
  };
  models.forEach(visit);
  return out;
}

/** The Prisma client delegate for a model, e.g. "SalesItem" → prisma.salesItem. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const delegate = (client: any, name: string) => client[name[0].toLowerCase() + name.slice(1)];

const scalarFields = (m: Model) => m.fields.filter((f) => f.kind === "scalar" || f.kind === "enum");

function encode(value: unknown): unknown {
  if (value instanceof Uint8Array) return { $b64: Buffer.from(value).toString("base64") };
  if (value instanceof Prisma.Decimal) return value.toString();
  return value;
}

/** Turns a JSON row back into values Prisma accepts. */
function decode(m: Model, row: Row): Row {
  const out: Row = {};
  for (const f of scalarFields(m)) {
    if (!(f.name in row)) continue;
    const v = row[f.name];
    if (v === null) out[f.name] = f.type === "Json" ? Prisma.DbNull : null;
    else if (f.type === "Bytes") out[f.name] = new Uint8Array(Buffer.from((v as { $b64: string }).$b64, "base64"));
    else if (f.type === "DateTime") out[f.name] = new Date(v as string);
    else out[f.name] = v;
  }
  if (m.name === "User") {
    // Nobody stays signed in through a restore, and backups from before per-person areas get their role's usual areas.
    out.sessionId = null;
    if (!Array.isArray(row.permissions)) out.permissions = [...(ROLE_DEFAULTS[row.role as Role] ?? ["dashboard"])];
  }
  return out;
}

export async function buildBackup(includeImages: boolean): Promise<BackupFile> {
  const tables: Record<string, Row[]> = {};
  const counts: Record<string, number> = {};
  for (const m of orderedModels()) {
    if (m.name === MEDIA && !includeImages) continue;
    const rows: Row[] = await delegate(prisma, m.name).findMany();
    tables[m.name] = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, encode(v)])));
    counts[m.name] = rows.length;
  }
  return { format: FORMAT, version: VERSION, createdAt: new Date().toISOString(), includesImages: includeImages, counts, tables };
}

export const packBackup = (b: BackupFile) => gzipSync(Buffer.from(JSON.stringify(b)), { level: 9 });

/** Reads a downloaded backup (.json.gz or plain .json) and checks it is one of ours. */
export function unpackBackup(bytes: Buffer): BackupFile {
  let text: string;
  try {
    text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString("utf8");
  } catch {
    throw new Error("That file is not a backup from this system.");
  }
  let b: BackupFile;
  try { b = JSON.parse(text); } catch { throw new Error("That file is not a backup from this system."); }
  if (b?.format !== FORMAT || typeof b.tables !== "object") throw new Error("That file is not a backup from this system.");
  if (b.version > VERSION) throw new Error("This backup was made by a newer version of the system.");
  const known = new Set(orderedModels().map((m) => m.name));
  const unknown = Object.keys(b.tables).filter((t) => !known.has(t));
  if (unknown.length) throw new Error(`This backup has tables this system doesn't know (${unknown.join(", ")}).`);
  for (const t of ["User", "Setting"]) if (!b.tables[t]) throw new Error("This backup is incomplete.");
  if (!b.tables.User.some((u) => u.role === "SUPER_ADMIN" && u.active)) throw new Error("This backup has no active super admin, so nobody could sign in after restoring it.");
  return b;
}

/**
 * Replaces everything in the database with the backup, in one transaction: if anything fails, nothing changes.
 * Images are replaced only when the backup includes them.
 */
export async function restoreBackup(b: BackupFile) {
  const models = orderedModels().filter((m) => m.name !== MEDIA || b.includesImages);
  await prisma.$transaction(async (tx) => {
    for (const m of [...models].reverse()) await delegate(tx, m.name).deleteMany();
    for (const m of models) {
      const rows = b.tables[m.name] ?? [];
      for (let i = 0; i < rows.length; i += 500) {
        await delegate(tx, m.name).createMany({ data: rows.slice(i, i + 500).map((r) => decode(m, r)) });
      }
    }
  }, { timeout: 180_000, maxWait: 20_000 });
}

export async function saveSnapshot(kind: "auto" | "manual" | "before-restore", createdBy: string | null, note?: string) {
  const b = await buildBackup(false);
  const data = packBackup(b);
  const snap = await prisma.backupSnapshot.create({ data: { kind, note, createdBy, size: data.length, counts: b.counts, data: new Uint8Array(data) }, select: { id: true, createdAt: true, size: true } });
  // Prune old copies.
  const keep = kind === "auto" ? KEEP_AUTO : KEEP_OTHER;
  const kinds = kind === "auto" ? ["auto"] : ["manual", "before-restore"];
  const old = await prisma.backupSnapshot.findMany({ where: { kind: { in: kinds } }, orderBy: { createdAt: "desc" }, skip: keep, select: { id: true } });
  if (old.length) await prisma.backupSnapshot.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return snap;
}

let lastCheck = 0;
/** Makes the daily automatic copy if the last one is more than a day old. Cheap to call often. */
export async function autoSnapshotIfDue() {
  if (Date.now() - lastCheck < 60 * 60 * 1000) return; // check at most hourly per server
  lastCheck = Date.now();
  const last = await prisma.backupSnapshot.findFirst({ where: { kind: "auto" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (last && Date.now() - last.createdAt.getTime() < 23 * 60 * 60 * 1000) return;
  await saveSnapshot("auto", null, "Daily automatic copy");
}

export const backupFileName = (d = new Date()) => `adde-general-backup-${d.toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json.gz`;
