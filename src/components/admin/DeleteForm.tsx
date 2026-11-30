import { Trash2 } from "lucide-react";
import { ConfirmButton } from "./ConfirmButton";

/** A delete button that confirms first. `what` names the record in the question, e.g. "customer Ali Store". */
export function DeleteForm({ action, id, back, what, label = "Delete", variant = "link", className = "" }: {
  action: (f: FormData) => Promise<void>; id: string; back: string; what: string; label?: string; variant?: "link" | "button"; className?: string;
}) {
  return (
    <form action={action} className={className}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="_back" value={back} />
      <ConfirmButton
        message={`Delete ${what}? This cannot be undone.`}
        className={variant === "button" ? "btn btn-outline gap-2 text-sm text-burgundy" : "inline-flex items-center gap-1 text-xs text-burgundy underline"}
      >
        {variant === "button" && <Trash2 size={16} aria-hidden />}{label}
      </ConfirmButton>
    </form>
  );
}
