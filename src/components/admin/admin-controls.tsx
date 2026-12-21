"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/server/actions";
import { unlockAdminPages } from "@/server/admin-actions";
import { TextField } from "../forms/fields";

const DANGER =
  "rounded-control bg-alert px-4 py-2.5 leading-none font-semibold text-on-alert hover:bg-alert-strong disabled:opacity-60";

export function SubmitButton({ className, children }: { className: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending}>
      {pending ? "Working…" : children}
    </button>
  );
}

/**
 * Sits inside a list's form. Counts the ticked rows, offers to tick them all,
 * and asks once more before deleting.
 */
export function SelectionBar({ noun }: { noun: [string, string] }) {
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
    update();
    form.addEventListener("change", update);
    return () => form.removeEventListener("change", update);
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
              <button
                type="button"
                className={`${DANGER} sm:ml-auto`}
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
  action: (formData: FormData) => Promise<void>;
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
