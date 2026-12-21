"use client";

import { useActionState, useState } from "react";
import { SpeciesPicker, type PickerOption } from "@/components/species-picker";
import {
  addComment,
  deleteSighting,
  suggestIdentification,
  type FormState,
} from "@/server/actions";
import { FormError, TextArea, TextField } from "./fields";

const start: FormState = {};

export function IdentifyForm({
  sightingId,
  current,
}: {
  sightingId: string;
  /** The viewer's existing suggestion, if they have one. */
  current: { species: PickerOption; reason: string | null } | null;
}) {
  const [state, action, pending] = useActionState(suggestIdentification, start);
  const [chosen, setChosen] = useState<PickerOption | null>(current?.species ?? null);
  return (
    <form action={action} className="space-y-4 rounded-control bg-mist p-4 sm:p-5">
      <FormError>{state.errors?.form}</FormError>
      <input type="hidden" name="sightingId" value={sightingId} />
      <SpeciesPicker
        label={current ? "Change your suggestion" : "What do you think it is?"}
        name="species"
        value={chosen}
        onChange={setChosen}
        error={state.errors?.species}
      />
      <TextField
        label="What makes you think so? (optional)"
        name="reason"
        maxLength={500}
        defaultValue={current?.reason ?? ""}
        error={state.errors?.reason}
      />
      <button className="button-primary" disabled={pending || !chosen}>
        {pending ? "Saving" : current ? "Update suggestion" : "Suggest this name"}
      </button>
    </form>
  );
}

export function CommentForm({ sightingId }: { sightingId: string }) {
  const [state, action, pending] = useActionState(addComment, start);
  return (
    <form action={action} className="space-y-3">
      <FormError>{state.errors?.form}</FormError>
      <input type="hidden" name="sightingId" value={sightingId} />
      <TextArea
        label="Add a comment"
        name="body"
        rows={3}
        maxLength={2000}
        defaultValue={state.values?.body}
        error={state.errors?.body}
      />
      <button className="button-quiet" disabled={pending}>
        {pending ? "Posting" : "Post comment"}
      </button>
    </form>
  );
}

export function DeleteSightingButton({ id }: { id: string }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="text-link" onClick={() => setConfirming(true)}>
        Delete this sighting
      </button>
    );
  }
  return (
    <form action={deleteSighting} className="rounded-control bg-alert-pale p-4">
      <input type="hidden" name="id" value={id} />
      <p className="font-medium">Delete this sighting, its photo and its comments for good?</p>
      <div className="mt-3 flex gap-2">
        <button className="rounded-control bg-alert px-4 py-2.5 leading-none font-semibold text-on-alert hover:bg-alert-strong">
          Delete sighting
        </button>
        <button type="button" className="button-quiet" onClick={() => setConfirming(false)}>
          Keep it
        </button>
      </div>
    </form>
  );
}
