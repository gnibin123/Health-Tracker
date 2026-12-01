import { useState } from "react";
import { ExternalLink, KeyRound, Link2, RefreshCw, Unlink } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/cards/Card";
import { Button } from "@/components/forms/Button";
import { Toggle } from "@/components/forms/fields";
import { ConfirmButton } from "@/components/feedback/Confirm";
import { useToast } from "@/components/feedback/Toast";
import { saveSettings } from "@/database/repo";
import { useSettings } from "@/hooks/useSettings";
import {
  connectHevy,
  defaultHevySettings,
  describeResult,
  disconnectHevy,
  syncHevy,
} from "@/services/hevy/sync";

function ago(iso?: string) {
  if (!iso) return "never";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return new Date(iso).toLocaleDateString();
}

export function HevyCard() {
  const s = useSettings();
  const hv = { ...defaultHevySettings(), ...s.hevy };
  const toast = useToast();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string>();

  const sync = async () => {
    setBusy("Starting…");
    try {
      const r = await syncHevy({ onProgress: setBusy });
      toast.show(describeResult(r));
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <Card raised aria-labelledby="hevy-h" className="lg:col-span-2">
      <CardHeader
        id="hevy-h"
        title="Hevy sync"
        icon={<Link2 size={16} />}
        sub="Optional. Bring your Hevy workouts and body measurements into CUT//TRACK."
        action={
          hv.apiKey ? <Badge tone="lime">Connected</Badge> : <Badge>Off</Badge>
        }
      />
      {!hv.apiKey ? (
        <div className="grid gap-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>
              Open Hevy on the web at{" "}
              <a
                className="inline-flex items-center gap-1 text-lime underline-offset-2 hover:underline"
                href="https://hevy.com/settings?developer"
                target="_blank"
                rel="noreferrer noopener"
              >
                hevy.com → Settings → Developer <ExternalLink size={12} />
              </a>{" "}
              (Hevy Pro).
            </li>
            <li>Create or copy your API key and paste it below.</li>
          </ol>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Hevy API key</span>
              <KeyRound
                size={16}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint"
              />
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                className="field pl-10"
                placeholder="Paste API key"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            <Button
              variant="primary"
              disabled={!key.trim() || !!busy}
              onClick={async () => {
                setBusy("Checking key…");
                try {
                  const u = await connectHevy(key);
                  setKey("");
                  toast.show(
                    `Connected to Hevy${u.name ? ` as ${u.name}` : ""}`,
                  );
                  setBusy(undefined);
                  await sync();
                } catch (e) {
                  toast.error(e);
                  setBusy(undefined);
                }
              }}
            >
              {busy ?? "Connect"}
            </Button>
          </div>
          <p className="text-xs text-faint">
            The key is stored only on this device and is never included in
            backup files. CUT//TRACK contacts api.hevyapp.com only when syncing
            — nothing else is ever sent anywhere.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              {hv.userName ? (
                <>
                  Connected as{" "}
                  <strong className="text-ink">{hv.userName}</strong>.{" "}
                </>
              ) : null}
              Last sync: {ago(hv.lastSyncAt)}
            </p>
            <Button
              variant="primary"
              icon={
                <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
              }
              disabled={!!busy}
              onClick={sync}
            >
              {busy ?? "Sync now"}
            </Button>
          </div>
          {hv.lastError && !busy && (
            <p
              role="alert"
              className="rounded-xl bg-amber/10 p-3 text-sm text-amber"
            >
              Last sync failed: {hv.lastError}
            </p>
          )}
          <div className="grid gap-x-6 sm:grid-cols-2">
            <Toggle
              label="Sync when the app opens"
              description="At most every 30 minutes, only when online."
              checked={hv.autoSync}
              onChange={(v) => saveSettings({ hevy: { ...hv, autoSync: v } })}
            />
            <Toggle
              label="Import body measurements"
              description="Weight, body fat and tape measurements fill in missing days only."
              checked={hv.importBody}
              onChange={(v) => saveSettings({ hevy: { ...hv, importBody: v } })}
            />
          </div>
          <p className="text-xs text-faint">
            Hevy workouts appear in Train and Strength. Exercises are matched to
            your library by name and equipment; others are added as custom
            exercises. Changes and deletions made in Hevy carry over on the next
            sync. Workouts you edit here are replaced if the same workout
            changes in Hevy. Values you entered yourself are never overwritten.
          </p>
          <div className="flex flex-wrap gap-2 border-t border-line-soft pt-3">
            <ConfirmButton
              size="sm"
              variant="ghost"
              icon={<Unlink size={14} />}
              confirmLabel="Disconnect? Imported data stays"
              onConfirm={async () => {
                await disconnectHevy(false);
                toast.show("Hevy disconnected. Imported workouts were kept.");
              }}
            >
              Disconnect
            </ConfirmButton>
            <ConfirmButton
              size="sm"
              variant="ghost"
              confirmLabel="Remove all Hevy-imported data?"
              onConfirm={async () => {
                await disconnectHevy(true);
                toast.show("Hevy disconnected and imported data removed.");
              }}
            >
              Disconnect and remove imported data
            </ConfirmButton>
          </div>
        </div>
      )}
    </Card>
  );
}
