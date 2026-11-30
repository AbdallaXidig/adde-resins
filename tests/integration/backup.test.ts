// Backup and restore, against the real (local) database.
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { buildBackup, packBackup, restoreBackup, saveSnapshot, unpackBackup } from "@/lib/backup";
import { createExpense } from "@/lib/finance";

const prisma = new PrismaClient();
const tag = `bak-${Date.now()}`;

afterAll(async () => {
  await prisma.backupSnapshot.deleteMany({ where: { note: { contains: tag } } });
  await prisma.$disconnect();
});

describe("backup and restore", () => {
  it("brings back deleted records exactly, including money, dates, JSON and images", async () => {
    const customer = await prisma.customer.create({ data: { name: `${tag} buyer`, source: "WALK_IN" } });
    const expense = await createExpense({ date: new Date("2026-11-01T00:00:00Z"), category: "Transport", description: `${tag} truck`, amount: 123.45, method: "CASH" }, "Test");
    const img = await prisma.mediaFile.create({ data: { id: `${crypto.randomUUID()}.webp`, data: new Uint8Array([1, 2, 3, 250]), size: 4 } });
    const before = { products: await prisma.product.count(), settings: await prisma.setting.count(), users: await prisma.user.count() };

    const file = packBackup(await buildBackup(true));
    const backup = unpackBackup(file);
    expect(backup.counts.Customer).toBeGreaterThan(0);

    // Lose some data...
    await prisma.expense.delete({ where: { id: expense.id } });
    await prisma.customer.delete({ where: { id: customer.id } });
    await prisma.mediaFile.delete({ where: { id: img.id } });
    await prisma.product.updateMany({ data: { name: "BROKEN" } });

    // ...and restore it.
    await restoreBackup(backup);
    const e = await prisma.expense.findUniqueOrThrow({ where: { id: expense.id } });
    expect(Number(e.amount)).toBe(123.45);
    expect(e.date.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(e.number).toBe(expense.number);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).name).toBe(`${tag} buyer`);
    expect([...(await prisma.mediaFile.findUniqueOrThrow({ where: { id: img.id } })).data]).toEqual([1, 2, 3, 250]);
    expect(await prisma.product.count({ where: { name: "BROKEN" } })).toBe(0);
    expect({ products: await prisma.product.count(), settings: await prisma.setting.count(), users: await prisma.user.count() }).toEqual(before);

    // Reference numbers keep counting from where they were, so no duplicate numbers after a restore.
    const next = await createExpense({ date: new Date(), category: "Transport", description: `${tag} next`, amount: 1, method: "CASH" }, "Test");
    expect(next.number).not.toBe(expense.number);

    await prisma.expense.deleteMany({ where: { description: { startsWith: tag } } });
    await prisma.customer.delete({ where: { id: customer.id } });
    await prisma.mediaFile.delete({ where: { id: img.id } });
  });

  it("refuses files that aren't backups, and saves compressed copies", async () => {
    expect(() => unpackBackup(Buffer.from("hello"))).toThrow(/not a backup/);
    expect(() => unpackBackup(Buffer.from(JSON.stringify({ format: "adde-backup", version: 1, tables: { User: [], Setting: [] } })))).toThrow(/super admin/);
    const snap = await saveSnapshot("manual", "Test", `${tag} copy`);
    expect(snap.size).toBeGreaterThan(100);
    const stored = await prisma.backupSnapshot.findUniqueOrThrow({ where: { id: snap.id } });
    expect(unpackBackup(Buffer.from(stored.data)).includesImages).toBe(false);
  });
});
