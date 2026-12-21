"use client";

import { useId, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { updatePrivacy } from "@/server/actions";

type Setting = "showEmail" | "hideLocations";

/** Switches that save as soon as they're flipped. */
export function PrivacySwitches({
  email,
  showEmail,
  hideLocations,
}: {
  email: string;
  showEmail: boolean;
  hideLocations: boolean;
}) {
  const [saved, setSaved] = useState<Setting | null>(null);
  return (
    <div className="divide-y divide-line">
      <Switch
        setting="showEmail"
        on={showEmail}
        onSaved={setSaved}
        saved={saved === "showEmail"}
        label="Show my email on my profile"
        detail={
          <>
            Off: only you can see <span className="font-medium break-all text-ink">{email}</span>.
            On: anyone who opens your profile can, so they can write to you.
          </>
        }
      />
      <Switch
        setting="hideLocations"
        on={hideLocations}
        onSaved={setSaved}
        saved={saved === "hideLocations"}
        label="Keep the exact location of all my sightings private"
        detail="Others see an area about 20 km across instead of the exact spot, for every sighting you’ve added and will add. Turning it off later only affects new sightings."
      />
    </div>
  );
}

function Switch({
  setting,
  on,
  saved,
  onSaved,
  label,
  detail,
}: {
  setting: Setting;
  on: boolean;
  saved: boolean;
  onSaved: (setting: Setting) => void;
  label: string;
  detail: ReactNode;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(on);
  return (
    <div className="flex items-start justify-between gap-5 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <p id={`${id}-detail`} className="mt-1 text-[0.95rem] text-soft">
          {detail}
        </p>
        <p role="status" className="mt-1 text-[0.95rem] font-medium text-primary empty:hidden">
          {pending ? "Saving" : saved ? "Saved" : ""}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={shown}
        aria-describedby={`${id}-detail`}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setShown(!shown);
            await updatePrivacy(setting, !shown);
            onSaved(setting);
          })
        }
        className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-70 ${shown ? "bg-primary" : "bg-edge"}`}
      >
        <span
          className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${shown ? "translate-x-5" : ""}`}
        />
      </button>
    </div>
  );
}
