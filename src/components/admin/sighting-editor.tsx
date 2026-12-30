"use client";

import { startTransition, useActionState, useState } from "react";
import { LocationPicker, type Coordinates } from "../map/location-picker";
import { SpeciesPicker, type PickerOption } from "../species-picker";
import { FormError, TextArea, TextField } from "../forms/fields";
import type { FormState } from "@/server/actions";
import { adminSaveSighting } from "@/server/admin-actions";

const start: FormState = {};

/**
 * Changes what a sighting is called, its sharer's own name for it, when and where it was
 * seen, and its notes.
 */
export function SightingEditor({
  id,
  community,
  checked,
  name,
  peoplesChoice,
  ownName,
  observedOn,
  today,
  notes,
  location,
  hideLocation,
}: {
  id: string;
  community: boolean;
  /** The name was set by an admin. */
  checked: boolean;
  name: PickerOption | null;
  /** What people's suggestions call it now, for the "let people decide" choice. */
  peoplesChoice: string;
  /** What the person who shared it calls it. Only sightings shared here have one. */
  ownName: string;
  observedOn: string;
  today: string;
  notes: string;
  location: Coordinates | null;
  hideLocation: boolean;
}) {
  const [state, save, saving] = useActionState(adminSaveSighting, start);
  const [mode, setMode] = useState<"people" | "set">(community && !checked ? "people" : "set");
  const [species, setSpecies] = useState<PickerOption | null>(name);
  const [point, setPoint] = useState<Coordinates | null>(location);
  // Controlled, so what was typed stays put while saving and after a failed save.
  const [date, setDate] = useState(observedOn);
  const [text, setText] = useState(notes);
  const [own, setOwn] = useState(ownName);
  const [hidden, setHidden] = useState(hideLocation);
  const errors = state.errors ?? {};

  return (
    <form
      // Before the page's script loads, the form posts to the server as usual. After,
      // it's sent from onSubmit instead: React resets a form after its action runs,
      // which put back the old name choice, and a second save would have used it.
      action={save}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => save(data));
      }}
      className="space-y-7"
    >
      <input type="hidden" name="id" value={id} />

      {community ? (
        <fieldset>
          <legend className="mb-2 font-medium">Name</legend>
          <div className="space-y-2">
            <label className="flex gap-3">
              <input
                type="radio"
                name="nameMode"
                value="people"
                checked={mode === "people"}
                onChange={() => setMode("people")}
                className="mt-1 size-4.5 shrink-0 accent-primary"
              />
              <span>
                Let people’s suggestions decide
                <span className="block text-[0.95rem] text-soft">{peoplesChoice}</span>
              </span>
            </label>
            <label className="flex gap-3">
              <input
                type="radio"
                name="nameMode"
                value="set"
                checked={mode === "set"}
                onChange={() => setMode("set")}
                className="mt-1 size-4.5 shrink-0 accent-primary"
              />
              <span>
                Set the name myself
                <span className="block text-[0.95rem] text-soft">
                  Shown as “Checked by Zetheon”. New suggestions won’t change it.
                </span>
              </span>
            </label>
          </div>
          {mode === "set" && (
            <div className="mt-4">
              <SpeciesPicker
                label="Species"
                name="species"
                value={species}
                onChange={setSpecies}
                error={errors.species}
              />
            </div>
          )}
        </fieldset>
      ) : (
        <SpeciesPicker
          label="Name"
          hint="Changing it marks the record as checked by Zetheon."
          name="species"
          value={species}
          onChange={setSpecies}
          error={errors.species}
        />
      )}

      {community && (
        <TextField
          label="Their name for it"
          hint="Optional. A breed or a pet’s name, shown above the species."
          name="ownName"
          value={own}
          onChange={(event) => setOwn(event.target.value)}
          maxLength={60}
          autoComplete="off"
          error={errors.ownName}
        />
      )}

      <TextField
        label="Date seen"
        name="observedOn"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        min="1950-01-01"
        max={today}
        required
        hint={community ? "Changing it marks the date as added by hand." : undefined}
        error={errors.observedOn}
      />

      <TextArea
        label="Notes"
        name="notes"
        value={text}
        onChange={(event) => setText(event.target.value)}
        error={errors.notes}
      />

      {community && point && (
        <div>
          <p className="mb-1.5 font-medium">Exact location</p>
          <p className="-mt-0.5 mb-2 text-[0.95rem] text-soft">
            Click the map to move it. Moving it marks the location as added by hand.
          </p>
          <LocationPicker value={point} onChange={setPoint} error={errors.location} />
          <input type="hidden" name="lat" value={point.lat} />
          <input type="hidden" name="lng" value={point.lng} />
        </div>
      )}

      {community && (
        <label className="flex gap-3">
          <input
            type="checkbox"
            name="hideLocation"
            checked={hidden}
            onChange={(event) => setHidden(event.target.checked)}
            className="mt-1 size-4.5 shrink-0 accent-primary"
          />
          <span>
            Keep the exact location private
            <span className="block text-[0.95rem] text-soft">
              Everyone else sees an area about 20 km across.
            </span>
          </span>
        </label>
      )}

      <FormError>{errors.form}</FormError>
      <div className="flex items-center gap-4">
        <button className="button-primary" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </button>
        {state.ok && !saving && (
          <p role="status" className="font-medium text-primary">
            Saved
          </p>
        )}
      </div>
    </form>
  );
}
