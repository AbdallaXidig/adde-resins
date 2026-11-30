import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/site/Logo";

/** The centred card used by the sign-in, forgot-password and reset pages. */
export function AuthShell({ title, back = { href: "/", label: "Back to website" }, children }: { title: string; back?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <a href={back.href} className="mb-4 inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-brown hover:bg-sand">
          <ArrowLeft size={16} aria-hidden className="rtl:rotate-180" />{back.label}
        </a>
        <div className="card w-full p-8">
          <Logo preload className="mx-auto h-16 w-auto" />
          <h1 className="mt-6 text-center text-2xl font-semibold">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
