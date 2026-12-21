"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { REPORT_REASONS, type ReportReason } from "@/lib/reports";
import { reportSighting, type FormState } from "@/server/actions";
import { FormError, TextArea } from "./forms/fields";
import { FlagIcon } from "./icons";

const start: FormState = {};

/**
 * A "Report" button beside the like button, which opens a short form underneath. Anyone
 * can report, logged in or not. Only Zetheon's team sees reports.
 */
export function ReportSighting({
  sightingId,
  current,
  children,
}: {
  sightingId: string;
  /** The viewer's own report, while it's still open. */
  current: { reason: ReportReason; details: string; on: string } | null;
  /** Shown first in the same row, such as the like button. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reportSighting, start);
  const panel = useId();
  const heading = useId();
  const sent = state.ok === true;
  const reported = sent || current !== null;
  const chosen = state.values?.reason ?? current?.reason;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {children}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
          className={`inline-flex items-center gap-2 rounded-full px-3 py-2 leading-none font-medium hover:bg-mist hover:text-ink ${reported ? "text-alert" : "text-soft"}`}
        >
          <FlagIcon className={`size-5 ${reported ? "fill-current" : ""}`} />
          {reported ? "Reported" : "Report"}
        </button>
      </div>

      <section
        id={panel}
        aria-labelledby={heading}
        hidden={!open}
        className="mt-4 max-w-2xl rounded-control border border-line bg-raised p-4 sm:p-5"
      >
        {sent ? (
          <div role="status">
            <h2 id={heading} className="text-lg font-semibold">
              Thanks for telling us
            </h2>
            <p className="mt-1 text-soft">
              Zetheon’s team will look at this sighting and fix or remove it if something’s wrong.
            </p>
            <button type="button" className="button-quiet mt-4" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        ) : (
          <form action={action} className="space-y-4">
            <div>
              <h2 id={heading} className="text-lg font-semibold">
                {current ? "You’ve reported this sighting" : "Report a problem with this sighting"}
              </h2>
              <p className="mt-0.5 text-soft">
                {current
                  ? `You sent this on ${current.on}. You can change what you said.`
                  : "Only Zetheon’s team will see your report."}
              </p>
            </div>
            <FormError>{state.errors?.form}</FormError>
            <input type="hidden" name="sightingId" value={sightingId} />
            <fieldset aria-describedby={state.errors?.reason ? `${panel}-reason` : undefined}>
              <legend className="mb-1.5 font-medium">What’s wrong?</legend>
              <div className="grid gap-x-3 sm:grid-cols-2">
                {REPORT_REASONS.map((reason) => (
                  <label
                    key={reason.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-control py-1.5"
                  >
                    <input
                      type="radio"
                      name="reason"
                      value={reason.id}
                      required
                      defaultChecked={chosen === reason.id}
                      className="size-4.5 shrink-0 accent-primary"
                    />
                    {reason.label}
                  </label>
                ))}
              </div>
              {state.errors?.reason && (
                <p id={`${panel}-reason`} className="mt-1.5 text-[0.95rem] font-medium text-alert">
                  {state.errors.reason}
                </p>
              )}
            </fieldset>
            <TextArea
              label="Tell us more"
              hint="What should we look at, and why?"
              name="details"
              rows={3}
              maxLength={1000}
              required
              defaultValue={state.values?.details ?? current?.details}
              error={state.errors?.details}
            />
            <div className="flex flex-wrap gap-2">
              <button className="button-primary" disabled={pending}>
                {pending ? "Sending" : current ? "Update report" : "Send report"}
              </button>
              <button type="button" className="button-quiet" onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
