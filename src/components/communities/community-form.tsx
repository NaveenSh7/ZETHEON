"use client";

import { useActionState, useState } from "react";
import { FormError, TextArea, TextField } from "@/components/forms/fields";
import { COMMUNITY_ABOUT_MAX, COMMUNITY_NAME_MAX, COMMUNITY_RULES_MAX } from "@/lib/communities";
import type { FormState } from "@/server/actions";

const PRIVACY = [
  {
    id: "public",
    label: "Public",
    hint: "Anyone can find it, read it and join.",
  },
  {
    id: "private",
    label: "Private",
    hint: "Only people you send the invite link to can join. Only members see posts.",
  },
] as const;

type Saved = {
  id: string;
  name: string;
  about: string | null;
  rules: string | null;
  private: boolean;
};

/** Starting a community, or changing one. The address never changes once it's made. */
export function CommunityForm({
  action,
  community,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  /** The community being changed. Leave out to start a new one. */
  community?: Saved;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const { errors, values } = state;
  const [about, setAbout] = useState(values?.about ?? community?.about ?? "");
  const privacy = values?.privacy ?? (community?.private ? "private" : "public");

  return (
    <form action={formAction} className="max-w-2xl space-y-6" noValidate>
      <FormError>{errors?.form}</FormError>
      {community && <input type="hidden" name="id" value={community.id} />}
      <TextField
        label="Name"
        hint={community && "The link stays the same if you rename it."}
        name="name"
        maxLength={COMMUNITY_NAME_MAX}
        autoComplete="off"
        required
        defaultValue={values?.name ?? community?.name}
        error={errors?.name}
      />
      <div>
        <TextArea
          label="About (optional)"
          hint="One or two lines on what it’s for."
          name="about"
          rows={2}
          maxLength={COMMUNITY_ABOUT_MAX}
          value={about}
          onChange={(event) => setAbout(event.target.value)}
          error={errors?.about}
        />
        <p className="mt-1 text-right text-[0.9rem] text-soft" aria-live="polite">
          {COMMUNITY_ABOUT_MAX - about.length} characters left
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 font-medium">Who can join?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {PRIVACY.map((option) => (
            <label
              key={option.id}
              className="flex cursor-pointer gap-3 rounded-control border border-line p-4 hover:border-edge has-[:checked]:border-primary has-[:checked]:bg-mist"
            >
              <input
                type="radio"
                name="privacy"
                value={option.id}
                defaultChecked={privacy === option.id}
                className="mt-1 size-4.5 shrink-0 accent-primary"
              />
              <span>
                <span className="block font-semibold">{option.label}</span>
                <span className="mt-0.5 block text-[0.95rem] text-soft">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {errors?.privacy && (
          <p className="mt-1.5 text-[0.95rem] font-medium text-alert">{errors.privacy}</p>
        )}
      </fieldset>

      <TextArea
        label="Rules (optional)"
        hint="Put each rule on its own line."
        name="rules"
        rows={5}
        maxLength={COMMUNITY_RULES_MAX}
        placeholder={"Be kind.\nOnly post your own photos.\nNo exact locations for nests."}
        defaultValue={values?.rules ?? community?.rules ?? ""}
        error={errors?.rules}
      />

      <div className="flex items-center gap-4">
        <button className="button-primary" disabled={pending}>
          {community
            ? pending
              ? "Saving"
              : "Save changes"
            : pending
              ? "Starting"
              : "Start community"}
        </button>
        {community && (
          <p role="status" className="font-medium text-primary">
            {state.ok && !pending ? "Saved" : ""}
          </p>
        )}
      </div>
    </form>
  );
}
