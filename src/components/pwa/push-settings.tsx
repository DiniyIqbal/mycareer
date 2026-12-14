"use client";

import { useEffect, useState, useTransition } from "react";
import {
  deletePushSubscription, savePushSubscription, sendTestPush, type PushResult,
} from "@/app/app/(workspace)/notifications/push-actions";

type Status = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on";
type InstallEvent = Event & { prompt: () => Promise<void> };

function vapidKey(): Uint8Array<ArrayBuffer> | null {
  const b64 = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!b64) return null;
  const padded = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** "App & notifications" card on the Notifications page. */
export function PushSettings() {
  const [status, setStatus] = useState<Status>("checking");
  const [result, setResult] = useState<PushResult | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    // Reading browser capabilities can only happen after mount (none on the server).
    /* eslint-disable react-hooks/set-state-in-effect */
    setInstalled(isStandalone());
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && !!vapidKey();
    if (!supported) {
      setStatus(isIos() && !isStandalone() ? "ios-install" : "unsupported");
    } else if (Notification.permission === "denied") {
      setStatus("denied");
    } else {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setStatus(sub ? "on" : "off"))
        .catch(() => setStatus("off"));
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvent(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function enable() {
    start(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey()! });
      const r = await savePushSubscription({ subscription: sub.toJSON(), userAgent: navigator.userAgent });
      setResult(r);
      if (r.ok) setStatus("on");
      else await sub.unsubscribe();
    });
  }

  function disable() {
    start(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await deletePushSubscription({ endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setStatus("off");
      setResult({ ok: true, message: "Notifications are off for this device." });
    });
  }

  return (
    <section aria-labelledby="app-settings" className="mb-6 rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
      <h2 id="app-settings" className="font-semibold">App &amp; notifications</h2>

      {!installed && (
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Install Al-Farhain Career on your phone or computer to open it like an app.{" "}
          {installEvent ? (
            <button type="button" className="font-medium underline" onClick={() => installEvent.prompt().then(() => setInstallEvent(null))}>
              Install now
            </button>
          ) : (
            <>On iPhone or iPad: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. On Android or a computer: use your browser&apos;s <strong>Install</strong> option.</>
          )}
        </p>
      )}

      <div className="mt-3">
        {status === "checking" && <p className="text-zinc-500 dark:text-zinc-400">Checking this device…</p>}
        {status === "unsupported" && <p className="text-zinc-600 dark:text-zinc-400">This browser does not support push notifications. You will still see them here.</p>}
        {status === "ios-install" && (
          <p className="text-zinc-600 dark:text-zinc-400">On iPhone and iPad, push notifications work once Al-Farhain Career is installed (Share → Add to Home Screen). Open it from your home screen and come back here.</p>
        )}
        {status === "denied" && (
          <p className="text-amber-700 dark:text-amber-400">Notifications are blocked for this site. Allow them in your browser or phone settings, then reload.</p>
        )}
        {(status === "off" || status === "on") && (
          <div className="flex flex-wrap items-center gap-3">
            <span>Push notifications on this device: <strong>{status === "on" ? "On" : "Off"}</strong></span>
            {status === "off" ? (
              <button type="button" disabled={pending} onClick={enable}
                className="rounded-md bg-zinc-900 px-3 py-1.5 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900">
                {pending ? "Turning on…" : "Turn on"}
              </button>
            ) : (
              <>
                <button type="button" disabled={pending} onClick={disable}
                  className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium disabled:opacity-60 dark:border-zinc-700">
                  Turn off
                </button>
                <button type="button" disabled={pending} className="underline"
                  onClick={() => start(async () => setResult(await sendTestPush()))}>
                  Send a test
                </button>
              </>
            )}
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          You get a notification for @mentions, being added to a hiring team, candidates withdrawing and new data
          requests. Notifications never show candidate names, so they are safe on a locked screen.
        </p>
        {result && (
          <p role={result.ok ? "status" : "alert"} className={`mt-1 ${result.ok ? "text-green-700 dark:text-green-500" : "text-red-700 dark:text-red-400"}`}>
            {result.ok ? result.message : result.error}
          </p>
        )}
      </div>
    </section>
  );
}
