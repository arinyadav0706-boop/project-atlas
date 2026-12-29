"use client";

import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import {
  CodeBlock,
  DEV_CARD,
  INK,
  KpiTile,
  MUTED,
  RISE,
} from "@/features/public-api/components/developer-parts";
import { SecretOnce, type RevealedSecret } from "@/features/public-api/components/secret-once-dialog";
import { TokensCard } from "@/features/public-api/components/token-list";
import { WebhooksCard } from "@/features/public-api/components/webhook-list";
import type { NewTokenInput } from "@/features/public-api/components/new-token-dialog";
import { developerCounts } from "@/features/public-api/lib/developer-display";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { preloadWhenIdle } from "@/shared/lib/preload";
import {
  MAX_TOKENS_PER_USER,
  MAX_WEBHOOKS_PER_ORG,
  type ApiTokenDto,
  type CreatedApiTokenDto,
  type DeveloperSettingsDto,
  type WebhookDeliveryDto,
  type WebhookDto,
  type WebhookEvent,
} from "@/features/public-api/types/public-api.types";

/** Cards rise one after another, 60ms apart (Stitch 26's motion spec). */
const stagger = (index: number): React.CSSProperties => ({ animationDelay: `${index * 60}ms` });

/**
 * Screen 26 (33_public_api.md §6, ADR-0082), ported from Stitch's code
 * (docs/05_UI/stitch/26-developer/code). One page, no tabs: tokens for
 * everyone, webhooks for an org admin (BR-12).
 */
// New token, New/Edit webhook and Deliveries open on a click; they load apart
// from the page, when it is idle (PERF-26).
const loadNewToken = () => import("@/features/public-api/components/new-token-dialog");
const loadNewWebhook = () => import("@/features/public-api/components/new-webhook-dialog");
const loadDeliveries = () => import("@/features/public-api/components/deliveries-dialog");
const NewTokenDialog = lazy(() => loadNewToken().then((m) => ({ default: m.NewTokenDialog })));
const NewWebhookDialog = lazy(() => loadNewWebhook().then((m) => ({ default: m.NewWebhookDialog })));
const DeliveriesDialog = lazy(() => loadDeliveries().then((m) => ({ default: m.DeliveriesDialog })));

export function DeveloperView({ baseUrl }: { baseUrl: string }) {
  const [data, setData] = useState<DeveloperSettingsDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [creatingToken, setCreatingToken] = useState(false);
  const [creatingWebhook, setCreatingWebhook] = useState(false);
  const newTokenMounted = useOpenedOnce(creatingToken);
  const newWebhookMounted = useOpenedOnce(creatingWebhook);
  const [editingHook, setEditingHook] = useState<WebhookDto | null>(null);
  // Both are irreversible, so each asks first (audit S-18).
  const [revoking, setRevoking] = useState<ApiTokenDto | null>(null);
  const [deletingHook, setDeletingHook] = useState<WebhookDto | null>(null);
  const [revealed, setRevealed] = useState<RevealedSecret | null>(null);
  const [deliveries, setDeliveries] = useState<{
    webhook: WebhookDto;
    rows: WebhookDeliveryDto[] | null;
  } | null>(null);
  const [redelivering, setRedelivering] = useState<string | null>(null);
  // Relative times are computed in the browser only, against one clock.
  const now = useIsClient() ? new Date() : null;

  const load = useCallback(async () => {
    try {
      setData(await apiRequest<DeveloperSettingsDto>("/api/developer/tokens"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load developer settings.");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the server; state is set from its response
    void load();
  }, [load]);

  const canManageWebhooks = data?.canManageWebhooks ?? false;
  useEffect(() => preloadWhenIdle(loadNewToken), []);
  useEffect(() => {
    if (!canManageWebhooks) return;
    const cancelWebhook = preloadWhenIdle(loadNewWebhook);
    const cancelDeliveries = preloadWhenIdle(loadDeliveries);
    return () => {
      cancelWebhook();
      cancelDeliveries();
    };
  }, [canManageWebhooks]);

  const mutate = useCallback(
    async <T,>(fn: () => Promise<T>, success: string): Promise<T | null> => {
      setBusy(true);
      try {
        const result = await fn();
        await load();
        toast.success(success);
        return result;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "That didn't work.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const createToken = async (input: NewTokenInput) => {
    const result = await mutate(
      () =>
        apiRequest<CreatedApiTokenDto>("/api/developer/tokens", { method: "POST", body: input }),
      "Token created.",
    );
    if (!result) return false;
    setCreatingToken(false);
    setRevealed({ kind: "token", name: result.name, secret: result.plaintext });
    return true;
  };

  const createWebhook = async (input: { url: string; events: WebhookEvent[] }) => {
    const result = await mutate(
      () => apiRequest<WebhookDto>("/api/developer/webhooks", { method: "POST", body: input }),
      "Webhook created.",
    );
    if (!result?.secret) return false;
    setCreatingWebhook(false);
    setRevealed({ kind: "webhook", url: result.url, secret: result.secret });
    return true;
  };

  const openDeliveries = async (hook: WebhookDto) => {
    setDeliveries({ webhook: hook, rows: null });
    try {
      setDeliveries({
        webhook: hook,
        rows: await apiRequest<WebhookDeliveryDto[]>(`/api/developer/webhooks/${hook.id}/deliveries`),
      });
    } catch {
      toast.error("Couldn't load deliveries.");
      setDeliveries(null);
    }
  };

  // BR-16: the server answers with the new delivery after its first attempt,
  // so the toast can say how it went rather than just "queued".
  const redeliver = async (hook: WebhookDto, row: WebhookDeliveryDto) => {
    setRedelivering(row.id);
    try {
      const sent = await apiRequest<WebhookDeliveryDto>(
        `/api/developer/webhooks/${hook.id}/deliveries/${row.id}/redeliver`,
        { method: "POST" },
      );
      const stillOff = hook.active ? undefined : "Sent once as a test. The webhook is still off.";
      if (sent.status === "SUCCEEDED") {
        toast.success("Redelivered. The endpoint accepted it.", { description: stillOff });
      } else if (sent.status === "PENDING") {
        toast.warning("Redelivery failed. It will be retried.", { description: sent.error ?? undefined });
      } else {
        toast.error("Redelivery failed.", {
          description: [sent.error, stillOff].filter(Boolean).join(" ") || undefined,
        });
      }
      const rows = await apiRequest<WebhookDeliveryDto[]>(`/api/developer/webhooks/${hook.id}/deliveries`);
      setDeliveries((current) => (current?.webhook.id === hook.id ? { webhook: hook, rows } : current));
      // A final failure can count toward the auto-disable (BR-10), which the card shows.
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't redeliver.");
    } finally {
      setRedelivering(null);
    }
  };

  if (!data) {
    return <p className={cn("text-[13px]", MUTED)}>Loading…</p>;
  }

  const admin = data.canManageWebhooks;
  const counts = developerCounts(data, now);
  const curl = `curl -H "Authorization: Bearer eag_…" ${baseUrl}/api/v1/me`;

  return (
    // p-2 on top of the shell's 24px gives Stitch's 32px.
    <div className="flex flex-col gap-6 p-2 tabular-nums">
      <header className="flex flex-col gap-2.5">
        <Link
          href="/profile"
          // #2F7EDA on white is 4.1:1 → #2777D2.
          className="w-fit rounded text-[13px] font-medium text-[#2777D2] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
        >
          ‹ Profile
        </Link>
        <div className="flex items-center gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF0FB] text-[#4B5FBF] dark:bg-cat-blue-tint dark:text-cat-blue-ink">
            <MaterialSymbol name={ms.code} size={22} />
          </span>
          <div>
            <h1 className={cn("text-[22px] font-semibold leading-[1.25] tracking-[-0.01em]", INK)}>
              Developer
            </h1>
            <p className={cn("mt-0.5 text-[13px]", MUTED)}>
              {admin
                ? "API tokens and webhooks for your scripts and integrations."
                : "API tokens for your scripts and integrations."}
            </p>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KpiTile
          icon={ms.key}
          tint="bg-[#EAF3FD] text-[#2F7EDA] dark:bg-cat-blue-tint dark:text-cat-blue-ink"
          label="Active tokens"
          value={counts.activeTokens}
          of={MAX_TOKENS_PER_USER}
          style={stagger(0)}
        />
        {admin && (
          <>
            <KpiTile
              icon={ms.webhook}
              tint="bg-[#F1EDFB] text-[#7950F2] dark:bg-cat-violet-tint dark:text-cat-violet-ink"
              label="Webhooks"
              value={counts.webhooks}
              of={MAX_WEBHOOKS_PER_ORG}
              style={stagger(1)}
            />
            <KpiTile
              icon={ms.warning}
              tint="bg-[#FFF4E6] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink"
              label="Needs attention"
              value={counts.needsAttention}
              style={stagger(2)}
            />
          </>
        )}
      </div>

      <section aria-labelledby="start-title" style={stagger(1)} className={cn(DEV_CARD, "gap-3", RISE)}>
        <h2 id="start-title" className={cn("text-[15px] font-semibold", INK)}>
          Getting started
        </h2>
        <CodeBlock
          value={curl}
          label="example request"
          className="rounded-[20px] py-3.5 pl-5 pr-4"
          codeClassName="overflow-x-auto"
        >
          <span className="text-[#9AA7FF]">curl</span> -H{" "}
          <span className="text-[#B4BEFE]">&quot;Authorization: Bearer eag_…&quot;</span>{" "}
          {baseUrl}/api/v1/me
        </CodeBlock>
        <p className={cn("text-xs", MUTED)}>
          Every list is cursor-paginated and every response carries your remaining rate budget
          in{" "}
          <code className="rounded-full border border-[#E8EAED] bg-[#F8F9FA] px-1.5 py-0.5 font-mono text-[11px] text-[#2E3440] dark:border-border dark:bg-surface-sunken dark:text-foreground-soft">
            X-RateLimit-Remaining
          </code>
          .
        </p>
      </section>

      <TokensCard
        tokens={data.tokens}
        busy={busy}
        now={now}
        onNew={() => setCreatingToken(true)}
        onRevoke={setRevoking}
        style={stagger(2)}
      />

      {admin && (
        <WebhooksCard
          webhooks={data.webhooks}
          busy={busy}
          onNew={() => setCreatingWebhook(true)}
          onToggleActive={(hook, active) =>
            void mutate(
              () =>
                apiRequest(`/api/developer/webhooks/${hook.id}`, {
                  method: "PATCH",
                  body: { active },
                }),
              active ? "Webhook enabled." : "Webhook disabled.",
            )
          }
          onOpenDeliveries={(hook) => void openDeliveries(hook)}
          onEdit={setEditingHook}
          onDelete={setDeletingHook}
          style={stagger(3)}
        />
      )}

      {newTokenMounted && (
        <Suspense fallback={null}>
          <NewTokenDialog
            open={creatingToken}
            busy={busy}
            onClose={() => setCreatingToken(false)}
            onCreate={createToken}
          />
        </Suspense>
      )}
      {admin && newWebhookMounted && (
        <Suspense fallback={null}>
          <NewWebhookDialog
            open={creatingWebhook}
            busy={busy}
            onClose={() => setCreatingWebhook(false)}
            onCreate={createWebhook}
          />
        </Suspense>
      )}
      {admin && editingHook && (
        <Suspense fallback={null}>
          <NewWebhookDialog
            key={editingHook.id}
            open
            busy={busy}
            initial={{ url: editingHook.url, events: editingHook.events }}
            onClose={() => setEditingHook(null)}
            onCreate={async (input) => {
              const saved = await mutate(
                () =>
                  apiRequest(`/api/developer/webhooks/${editingHook.id}`, { method: "PATCH", body: input }),
                "Webhook saved.",
              );
              if (saved === null) return false;
              setEditingHook(null);
              return true;
            }}
          />
        </Suspense>
      )}
      <ConfirmDialog
        open={revoking !== null}
        title={revoking ? `Revoke “${revoking.name}”?` : ""}
        description="Anything still using it stops working at once. This can't be undone — you'd create a new token instead."
        confirmLabel="Revoke token"
        busyLabel="Revoking…"
        onConfirm={async () => {
          if (!revoking) return true;
          const token = revoking;
          return (
            (await mutate(
              () => apiRequest(`/api/developer/tokens/${token.id}`, { method: "DELETE" }),
              "Token revoked.",
            )) !== null
          );
        }}
        onOpenChange={(open) => !open && setRevoking(null)}
      />
      <ConfirmDialog
        open={deletingHook !== null}
        title="Delete this webhook?"
        description={
          <>
            <span className="break-all font-mono text-xs">{deletingHook?.url}</span> stops receiving
            events and its delivery history goes with it. To pause it instead, switch it off.
          </>
        }
        confirmLabel="Delete webhook"
        busyLabel="Deleting…"
        onConfirm={async () => {
          if (!deletingHook) return true;
          const hook = deletingHook;
          return (
            (await mutate(
              () => apiRequest(`/api/developer/webhooks/${hook.id}`, { method: "DELETE" }),
              "Webhook deleted.",
            )) !== null
          );
        }}
        onOpenChange={(open) => !open && setDeletingHook(null)}
      />
      {revealed && <SecretOnce revealed={revealed} onClose={() => setRevealed(null)} />}
      {deliveries && (
        <Suspense fallback={null}>
          <DeliveriesDialog
            deliveries={deliveries}
            now={now}
            redelivering={redelivering}
            onRedeliver={(row) => void redeliver(deliveries.webhook, row)}
            onClose={() => setDeliveries(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
