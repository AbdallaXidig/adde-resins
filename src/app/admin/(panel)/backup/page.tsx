import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { deleteSnapshotAction, makeSnapshotAction, restoreSnapshotAction, restoreUploadAction } from "../../actions/backup";
import { Flash, type FlashParams } from "@/components/admin/Flash";
import { DeleteForm } from "@/components/admin/DeleteForm";
import { Empty, PageHeader, Panel, fmtDateTime } from "@/components/admin/ui";

export const metadata = { title: "Backup & restore" };

const KIND: Record<string, string> = { auto: "Daily (automatic)", manual: "Made by hand", "before-restore": "Before a restore" };
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const summary = (counts: unknown) => {
  const c = (counts ?? {}) as Record<string, number>;
  return [["Product", "products"], ["Customer", "customers"], ["SalesDocument", "quotations/invoices"], ["Payment", "payments"], ["Expense", "expenses"]]
    .map(([k, label]) => `${c[k] ?? 0} ${label}`).join(" · ");
};

function RestoreFields() {
  return (
    <>
      <label className="text-sm"><span className="field-label">Type RESTORE to confirm</span><input name="confirm" required autoComplete="off" pattern="[Rr][Ee][Ss][Tt][Oo][Rr][Ee]" className="field" placeholder="RESTORE" /></label>
    </>
  );
}

export default async function Backup({ searchParams }: { searchParams: FlashParams }) {
  await requirePermission("backup");
  const sp = await searchParams;
  const snaps = await prisma.backupSnapshot.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, kind: true, note: true, size: true, counts: true, createdBy: true, createdAt: true } });
  return (
    <>
      <Flash saved={sp.saved} error={sp.error} />
      <PageHeader title="Backup & restore" text="A backup is a copy of everything in the system: products, customers, quotations, invoices, payments, purchases, expenses, website text, settings and users." />

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Download a backup to your computer">
          <p className="mb-4 text-sm text-muted">Keep a copy somewhere safe, such as Google Drive or a USB stick. Do this at least once a week. The file can be restored here at any time.</p>
          <div className="flex flex-wrap gap-2">
            <a href="/admin/backup/download" className="btn btn-primary">Download backup</a>
            <a href="/admin/backup/download?images=1" className="btn btn-outline">Download with uploaded photos</a>
          </div>
          <p className="mt-3 text-xs text-muted">The version with photos is larger. Photos that came with the website are not included because they are part of the website itself.</p>
        </Panel>

        <Panel title="Save a copy in the system now">
          <p className="mb-4 text-sm text-muted">The system also saves a copy automatically every day and keeps the last 14. Save one by hand before big changes, such as a price update.</p>
          <form action={makeSnapshotAction} className="flex flex-wrap gap-2">
            <input name="note" maxLength={200} placeholder="Note (optional), e.g. before price update" aria-label="Note" className="field flex-1" />
            <button type="submit" className="btn btn-primary">Save copy</button>
          </form>
        </Panel>
      </div>

      <Panel title="Saved copies" className="mt-6">
        {snaps.length === 0 ? <Empty>No saved copies yet. The first daily copy is made automatically within a day.</Empty> : (
          <div className="overflow-x-auto"><table className="admin-table min-w-[820px]">
            <thead><tr><th>Date</th><th>Type</th><th>Contents</th><th>Size</th><th /></tr></thead>
            <tbody>{snaps.map((s) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap">{fmtDateTime(s.createdAt)}{s.createdBy && <span className="block text-xs text-muted">by {s.createdBy}</span>}</td>
                <td>{KIND[s.kind] ?? s.kind}{s.note && <span className="block text-xs text-muted">{s.note}</span>}</td>
                <td className="text-sm">{summary(s.counts)}</td>
                <td className="whitespace-nowrap">{size(s.size)}</td>
                <td className="whitespace-nowrap">
                  <div className="flex flex-wrap items-center gap-3">
                    <a href={`/admin/backup/download?snapshot=${s.id}`} className="text-xs underline">Download</a>
                    <details className="text-xs">
                      <summary className="cursor-pointer text-burgundy underline">Restore</summary>
                      <form action={restoreSnapshotAction} className="mt-2 grid gap-2 rounded-lg border border-line bg-white p-3">
                        <input type="hidden" name="id" value={s.id} />
                        <p className="max-w-64 whitespace-normal text-muted">Everything in the system goes back to this date. Changes made after it are replaced.</p>
                        <RestoreFields />
                        <button type="submit" className="btn btn-outline text-burgundy">Restore this copy</button>
                      </form>
                    </details>
                    <DeleteForm action={deleteSnapshotAction} id={s.id} back="/admin/backup" what="this saved copy" />
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>

      <Panel title="Restore from a downloaded file" className="mt-6">
        <form action={restoreUploadAction} className="grid max-w-xl gap-3">
          <p className="text-sm text-muted">Use this if data was lost or deleted by mistake. Everything in the system is replaced by the file&apos;s contents, including users and passwords as they were then. A copy of the current data is saved first, so a restore can be undone.</p>
          <input name="file" type="file" required accept=".gz,.json,application/gzip,application/json" aria-label="Backup file" className="field" />
          <RestoreFields />
          <button type="submit" className="btn btn-outline text-burgundy">Restore from file</button>
        </form>
      </Panel>
    </>
  );
}
