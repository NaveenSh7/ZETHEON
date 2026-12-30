"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** The last page counted in this tab, so a page isn't counted twice for one visit to it. */
let counted: string | null = null;

/**
 * Tells the server which page was opened, for the admin analytics. Sent after the page has
 * loaded, so it never slows anything down. No cookies, and nothing about the person.
 */
export function VisitCounter() {
  const path = usePathname();
  useEffect(() => {
    if (path === counted || path.startsWith("/admin")) return;
    // Where the visit came from is only known on its first page.
    const first = counted === null;
    counted = path;
    const body = JSON.stringify({
      path,
      referrer: first ? document.referrer : null,
      touch: navigator.maxTouchPoints > 1,
    });
    // Plain text, so the browser sends it straight away without asking first.
    const sent = navigator.sendBeacon?.("/api/seen", new Blob([body], { type: "text/plain" }));
    if (!sent) fetch("/api/seen", { method: "POST", body, keepalive: true }).catch(() => {});
  }, [path]);
  return null;
}
