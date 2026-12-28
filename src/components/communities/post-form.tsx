"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { FormError, TextArea, TextField } from "@/components/forms/fields";
import { POST_BODY_MAX, POST_TITLE_MAX } from "@/lib/communities";
import { formatDate } from "@/lib/records";
import type { FormState } from "@/server/actions";
import { createPost } from "@/server/community-actions";

export type ShareableSighting = {
  id: string;
  name: string | null;
  observedOn: string;
  state: string;
};

/** Folded up until someone wants to post, so the feed stays the main thing. */
export function PostForm({
  communityId,
  sightings,
}: {
  communityId: string;
  sightings: ShareableSighting[];
}) {
  const [open, setOpen] = useState(false);
  const [posted, setPosted] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (previous: FormState, formData: FormData) => {
      const result = await createPost(previous, formData);
      if (result.ok) {
        setOpen(false);
        setPosted(true);
      }
      return result;
    },
    {},
  );
  const opener = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) title.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const { errors, values } = state;

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          ref={opener}
          type="button"
          className="button-primary"
          onClick={() => {
            setOpen(true);
            setPosted(false);
          }}
        >
          Create a post
        </button>
        <p role="status" className="font-medium text-primary">
          {posted ? "Your post is up." : ""}
        </p>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      aria-label="Create a post"
      className="space-y-5 rounded-photo border border-line bg-raised p-4 sm:p-6"
      noValidate
    >
      <FormError>{errors?.form}</FormError>
      <input type="hidden" name="communityId" value={communityId} />
      <TextField
        ref={title}
        label="Title"
        name="title"
        maxLength={POST_TITLE_MAX}
        autoComplete="off"
        required
        defaultValue={values?.title}
        error={errors?.title}
      />
      <TextArea
        label="Text (optional)"
        name="body"
        rows={4}
        maxLength={POST_BODY_MAX}
        defaultValue={values?.body}
        error={errors?.body}
        className="field field-sizing-content min-h-28"
      />
      {sightings.length > 0 && (
        <SightingSelect sightings={sightings} chosen={values?.sighting} error={errors?.sighting} />
      )}
      <div className="flex flex-wrap gap-3">
        <button className="button-primary" disabled={pending}>
          {pending ? "Posting" : "Post"}
        </button>
        <button type="button" className="button-quiet" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function SightingSelect({
  sightings,
  chosen,
  error,
}: {
  sightings: ShareableSighting[];
  chosen?: string;
  error?: string;
}) {
  return (
    <div>
      <label htmlFor="post-sighting" className="mb-1.5 block font-medium">
        Add one of your sightings (optional)
      </label>
      <select
        id="post-sighting"
        name="sighting"
        defaultValue={chosen ?? ""}
        className="field"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "post-sighting-error" : undefined}
      >
        <option value="">No sighting</option>
        {sightings.map((sighting) => (
          <option key={sighting.id} value={sighting.id}>
            {sighting.name ?? "Not named yet"}, {sighting.state}, {formatDate(sighting.observedOn)}
          </option>
        ))}
      </select>
      {error && (
        <p id="post-sighting-error" className="mt-1.5 text-[0.95rem] font-medium text-alert">
          {error}
        </p>
      )}
    </div>
  );
}
