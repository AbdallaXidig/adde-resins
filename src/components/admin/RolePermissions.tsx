"use client";
import { useState } from "react";
import type { Role } from "@prisma/client";
import { PERMISSIONS, PERMISSION_LABELS, ROLE_DEFAULTS, ROLE_LABELS, SUPER_ADMIN_ONLY, ALWAYS, type Permission } from "@/lib/permissions";

/**
 * Role picker plus one tick box per area. Choosing a role fills in that role's usual areas;
 * the super admin can then tick or untick areas for this one person.
 */
export function RolePermissions({ role: initialRole, permissions, disabled = false }: { role: Role; permissions: readonly string[]; disabled?: boolean }) {
  const [role, setRole] = useState<Role>(initialRole);
  const [picked, setPicked] = useState<Set<string>>(new Set(initialRole === "SUPER_ADMIN" ? PERMISSIONS : permissions));
  const isSuper = role === "SUPER_ADMIN";
  const changeRole = (r: Role) => {
    setRole(r);
    setPicked(new Set(ROLE_DEFAULTS[r]));
  };
  const toggle = (p: Permission) => setPicked((s) => {
    const n = new Set(s);
    if (n.has(p)) n.delete(p); else n.add(p);
    return n;
  });
  return (
    <div className="space-y-2">
      <input type="hidden" name="_perms" value="1" />
      <label className="block text-sm">
        <span className="field-label">Role</span>
        <select name="role" value={role} onChange={(e) => changeRole(e.target.value as Role)} disabled={disabled} className="field">
          {(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
        {disabled && <input type="hidden" name="role" value={role} />}
      </label>
      <fieldset className="rounded-lg border border-line p-3" disabled={disabled || isSuper}>
        <legend className="px-1 text-xs font-semibold text-muted">{isSuper ? "Super admins can use every area" : "Areas this person can use"}</legend>
        <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {PERMISSIONS.filter((p) => !SUPER_ADMIN_ONLY.includes(p) && !ALWAYS.includes(p)).map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="perm" value={p} checked={isSuper || picked.has(p)} onChange={() => toggle(p)} />
              {PERMISSION_LABELS[p]}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
