import { notFound } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { hasCapability } from "@/features/admin/authz/capabilities";
import { ADMIN_SECTIONS } from "@/features/admin/registry/admin-sections";
import { AdminConsoleNav } from "@/features/admin/components/admin-console-nav";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PageShell } from "@/shared/components/ui/page-shell";

// The admin console shell (13_admin.md, ADR-0022 §3, Stitch 24 / ADR-0080).
// The section list comes from the registry, filtered to the sections the
// actor's capabilities allow — the security boundary is each service's
// requireCapability; this gating is the matching UX. A caller with no admin
// capability at all gets 404.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  const allowedIds = actor
    ? ADMIN_SECTIONS.filter((s) => hasCapability(actor, s.capability)).map((s) => s.id)
    : [];
  if (allowedIds.length === 0) notFound();

  return (
    <PageShell>
      <header className="flex items-center gap-3.5">
        {/* The Admin module's lavender, on the header chip only. */}
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#F1F0F4] text-[#5E5A73] dark:bg-muted dark:text-foreground-soft">
          <MaterialSymbol name={ms.verified_user_fill1} size={22} />
        </div>
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-[1.3] tracking-[-0.01em] text-[#0B0D12] dark:text-foreground">
            Admin
          </h1>
          <p className="mt-0.5 text-sm text-[#5F6672] dark:text-muted-foreground">
            Organization control plane — settings, feature flags, and audit trail.
          </p>
        </div>
      </header>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <AdminConsoleNav allowedIds={allowedIds} />
        <div className="min-w-0">{children}</div>
      </div>
    </PageShell>
  );
}
