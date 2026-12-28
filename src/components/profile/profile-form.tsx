"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { PHOTO_TYPES } from "@/lib/identify";
import { showablePhoto } from "@/lib/photo-preview";
import { updateProfile, type FormState } from "@/server/actions";
import { Avatar } from "../avatar";
import { FormError, TextArea, TextField } from "../forms/fields";

const BIO_LIMIT = 200;

/** Photo, name and intro: what everyone sees at the top of the profile. */
export function ProfileForm({
  displayName,
  bio,
  avatarUrl,
}: {
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateProfile, {});
  const values = state.values ?? { displayName, bio: bio ?? "" };
  const [name, setName] = useState(values.displayName);
  const [intro, setIntro] = useState(values.bio);
  const [preview, setPreview] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const photoId = useId();

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const chosen = useRef<File | null>(null);
  const choose = (file: File | undefined) => {
    chosen.current = file ?? null;
    setPreview(null);
    setRemoving(false);
    if (!file) return;
    // An iPhone photo may need the server's help to show here. It's saved either way.
    showablePhoto(file).then(
      (shown) => chosen.current === file && setPreview(URL.createObjectURL(shown)),
      () => {},
    );
  };
  const shownPhoto = preview ?? (removing ? null : avatarUrl);

  return (
    <form action={action} className="space-y-6">
      <FormError>{state.errors?.form}</FormError>

      <div>
        <p className="mb-2 font-medium" id={photoId}>
          Profile photo
        </p>
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name={name || displayName} url={shownPhoto} size="lg" square />
          <div className="flex flex-wrap gap-3">
            <label className="button-quiet cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
              {shownPhoto ? "Change photo" : "Add a photo"}
              <input
                ref={fileInput}
                type="file"
                name="avatar"
                accept={PHOTO_TYPES}
                aria-describedby={photoId}
                className="sr-only"
                onChange={(event) => choose(event.target.files?.[0])}
              />
            </label>
            {shownPhoto && (
              <button
                type="button"
                className="text-link px-2"
                onClick={() => {
                  if (fileInput.current) fileInput.current.value = "";
                  setPreview(null);
                  setRemoving(true);
                }}
              >
                Remove
              </button>
            )}
          </div>
        </div>
        <input type="hidden" name="removeAvatar" value={removing ? "on" : ""} />
        {state.errors?.avatar && (
          <p className="mt-1.5 text-[0.95rem] font-medium text-alert">{state.errors.avatar}</p>
        )}
        <p className="mt-2 text-[0.95rem] text-soft">
          It’s cropped to a square. Location and camera details are removed.
        </p>
      </div>

      <TextField
        label="Name"
        hint="Shown with your sightings. It doesn’t have to be your real name."
        name="displayName"
        autoComplete="name"
        maxLength={60}
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={state.errors?.displayName}
      />
      <div>
        <TextArea
          label="Short intro"
          hint="A line or two about you, such as where you like to look for wildlife."
          name="bio"
          rows={3}
          maxLength={BIO_LIMIT}
          value={intro}
          onChange={(event) => setIntro(event.target.value)}
          error={state.errors?.bio}
        />
        <p className="mt-1 text-right text-[0.9rem] text-soft" aria-live="polite">
          {BIO_LIMIT - intro.length} characters left
        </p>
      </div>

      <div className="flex items-center gap-4">
        <button className="button-primary" disabled={pending}>
          {pending ? "Saving" : "Save profile"}
        </button>
        <p role="status" className="font-medium text-primary">
          {state.ok && !pending ? "Saved" : ""}
        </p>
      </div>
    </form>
  );
}
