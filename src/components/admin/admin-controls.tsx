"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/server/actions";
import { HIDE_REASON_MAX } from "@/lib/reports";
import { adminHideSightings, unlockAdminPages } from "@/server/admin-actions";
import { TextField } from "../forms/fields";

const DANGER =
  "rounded-control bg-alert px-4 py-2.5 leading-none font-semibold text-on-alert hover:bg-alert-strong disabled:opacity-60";

type Action = (formData: FormData) => Promise<void>;

/** `formAction` sends the form somewhere other than its own action. */
export function SubmitButton({
  className,
  children,
  formAction,
}: {
  className: string;
  children: ReactNode;
  formAction?: Action;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} formAction={formAction}>
      {pending ? "Working…" : children}
    </button>
  );
}

/**
 * Sits inside a list's form. Counts the ticked rows, offers to tick them all,
 * and asks once more before deleting. `also` is a second thing to do with them,
 * such as hiding, that's easy to undo so it doesn't ask.
 */
export function SelectionBar({
  noun,
  also,
}: {
  noun: [string, string];
  also?: { label: string; action: Action };
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const [boxes, setBoxes] = useState(0);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const all = () => [...form.querySelectorAll<HTMLInputElement>('input[name="ids"]')];
    const update = () => {
      setBoxes(all().length);
      setSelected(all().filter((box) => box.checked).length);
    };
    // React empties the form after an action; the boxes change only after "reset" fires.
    const afterReset = () => setTimeout(update);
    update();
    form.addEventListener("change", update);
    form.addEventListener("reset", afterReset);
    return () => {
      form.removeEventListener("change", update);
      form.removeEventListener("reset", afterReset);
    };
  }, []);

  const setAll = (checked: boolean) => {
    const form = anchor.current?.closest("form");
    form?.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((box) => {
      box.checked = checked;
    });
    setSelected(checked ? boxes : 0);
    if (!checked) setConfirming(false);
  };

  const label = (count: number) =>
    `${count.toLocaleString("en-IN")} ${count === 1 ? noun[0] : noun[1]}`;

  return (
    <div ref={anchor} className="sticky bottom-3 z-20 mt-4 empty:hidden">
      {selected > 0 && (
        <div
          role="region"
          aria-label="Selected"
          className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-control border border-edge bg-raised p-3 shadow-menu sm:px-4"
        >
          {confirming ? (
            <>
              <p className="font-medium">
                Delete {label(selected)} with their photos, suggestions and comments? This can’t be
                undone.
              </p>
              <div className="flex gap-2">
                <SubmitButton className={DANGER}>Delete {label(selected)}</SubmitButton>
                <button type="button" className="button-quiet" onClick={() => setConfirming(false)}>
                  Keep them
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="font-medium" aria-live="polite">
                {label(selected)} selected
              </p>
              {selected < boxes && (
                <button type="button" className="text-link" onClick={() => setAll(true)}>
                  Select all {boxes} on this page
                </button>
              )}
              <button type="button" className="text-link" onClick={() => setAll(false)}>
                Clear
              </button>
              {also && (
                <SubmitButton className="button-quiet sm:ml-auto" formAction={also.action}>
                  {also.label}
                </SubmitButton>
              )}
              <button
                type="button"
                className={`${DANGER} ${also ? "" : "sm:ml-auto"}`}
                onClick={() => setConfirming(true)}
              >
                Delete selected
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** A button that asks before doing something that can't be undone. */
export function ConfirmAction({
  action,
  fields,
  label,
  question,
  confirm,
  keep = "Cancel",
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  question: ReactNode;
  confirm: string;
  keep?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="text-link text-alert" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <form action={action} className="rounded-control bg-alert-pale p-4">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="font-medium">{question}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <SubmitButton className={DANGER}>{confirm}</SubmitButton>
        <button type="button" className="button-quiet" onClick={() => setAsking(false)}>
          {keep}
        </button>
      </div>
    </form>
  );
}

/**
 * Takes a sighting off the site without deleting it, with an optional note for the
 * person who shared it. It can be shown again at any time, so this asks only for the note.
 */
export function HideSighting({
  id,
  name,
  then,
  label = "Hide sighting",
}: {
  id: string;
  name: string;
  /** Where to go afterwards. Stays on the page without it. */
  then?: string;
  label?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="button-quiet" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <form
      action={adminHideSightings}
      aria-label={`Hide ${name}`}
      className="w-full max-w-xl rounded-control border border-edge bg-raised p-4"
    >
      <input type="hidden" name="ids" value={id} />
      {then && <input type="hidden" name="then" value={then} />}
      <p className="font-medium">Hide {name} from the site?</p>
      <p className="mt-1 mb-4 text-soft">
        It stays in the database with its photo, comments and likes. Only the person who shared it
        and the team can see it, and you can show it again at any time. Any open reports on it are
        marked as dealt with.
      </p>
      <TextField
        label="Reason (optional)"
        hint="The person who shared it will see this."
        name="reason"
        maxLength={HIDE_REASON_MAX}
        autoFocus
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <SubmitButton className="button-primary">Hide sighting</SubmitButton>
        <button type="button" className="button-quiet" onClick={() => setAsking(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const start: FormState = {};

export function UnlockForm({ next }: { next: string }) {
  const [state, action] = useActionState(unlockAdminPages, start);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next} />
      <TextField
        label="Admin password"
        name="password"
        type="password"
        autoComplete="current-password"
        autoFocus
        required
        error={state.errors?.password}
      />
      <SubmitButton className="button-primary">Open admin</SubmitButton>
    </form>
  );
}
