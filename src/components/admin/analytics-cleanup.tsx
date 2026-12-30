"use client";

import { startTransition, useActionState, useState } from "react";
import { CLEANUPS, type Cleanup } from "@/lib/analytics";
import { cleanUpAnalytics, type CleanupState } from "@/server/analytics-actions";

const start: CleanupState = {};

/** Deletes analytics data to free disk space, after a tick to say the admin is sure. */
export function AnalyticsCleanup() {
  // Kept by hand, so the choice stays put when the form comes back with a problem.
  const [choice, setChoice] = useState<Cleanup>("older-30");
  const [sure, setSure] = useState(false);
  const [state, action, pending] = useActionState(
    async (previous: CleanupState, formData: FormData) => {
      const result = await cleanUpAnalytics(previous, formData);
      // Ticked again for each delete, so a second click can't delete more by accident.
      if (result.done) setSure(false);
      return result;
    },
    start,
  );
  return (
    <form
      // Before the page's script loads, the form posts to the server as usual. After, it's
      // sent by hand, so that React doesn't reset the choices after each try.
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4"
    >
      <fieldset>
        <legend className="mb-2 font-medium">What to delete</legend>
        <div className="space-y-2">
          {(Object.entries(CLEANUPS) as [Cleanup, string][]).map(([id, label]) => (
            <label key={id} className="flex gap-3">
              <input
                type="radio"
                name="choice"
                value={id}
                checked={choice === id}
                onChange={() => setChoice(id)}
                className="mt-1 size-4.5 shrink-0 accent-primary"
              />
              <span>
                {label}
                {id === "everything" && (
                  <span className="block text-[0.95rem] text-soft">
                    The charts start again from today.
                  </span>
                )}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex gap-3">
        <input
          type="checkbox"
          name="sure"
          checked={sure}
          onChange={(event) => setSure(event.target.checked)}
          className="mt-1 size-4.5 shrink-0 accent-primary"
        />
        <span>I’m sure. Deleted data can’t be brought back.</span>
      </label>
      {state.error && (
        <p role="alert" className="font-medium text-alert-strong">
          {state.error}
        </p>
      )}
      {state.done && <p role="status">{state.done}</p>}
      <button
        disabled={pending}
        className="rounded-control bg-alert px-4 py-2.5 leading-none font-semibold text-on-alert hover:bg-alert-strong disabled:opacity-60"
      >
        {pending ? "Deleting" : "Delete"}
      </button>
    </form>
  );
}
