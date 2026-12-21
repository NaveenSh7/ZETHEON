"use client";

import Link from "next/link";
import { useActionState } from "react";
import { logIn, signUp, type FormState } from "@/server/actions";
import { FormError, TextField } from "./fields";

const start: FormState = {};
const withNext = (path: string, next: string) =>
  next === "/" ? path : `${path}?next=${encodeURIComponent(next)}`;

export function LogInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(logIn, start);
  return (
    <form action={action} className="space-y-5">
      <FormError>{state.errors?.form}</FormError>
      <input type="hidden" name="next" value={next} />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.values?.email}
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <button className="button-primary w-full" disabled={pending}>
        {pending ? "Logging in" : "Log in"}
      </button>
      <p className="text-soft">
        New here?{" "}
        <Link href={withNext("/signup", next)} className="text-link">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signUp, start);
  const { errors, values } = state;
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormError>{errors?.form}</FormError>
      <input type="hidden" name="next" value={next} />
      <TextField
        label="Your name"
        hint="Shown with your sightings. It doesn’t have to be your real name."
        name="displayName"
        autoComplete="name"
        required
        defaultValue={values?.displayName}
        error={errors?.displayName}
      />
      <TextField
        label="Username"
        hint="Letters, numbers and underscores. Used in your profile’s address."
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={values?.username}
        error={errors?.username}
      />
      <TextField
        label="Email"
        hint="Only used for logging in. Nobody else can see it."
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={values?.email}
        error={errors?.email}
      />
      <TextField
        label="Password"
        hint="At least 10 characters."
        name="password"
        type="password"
        autoComplete="new-password"
        required
        error={errors?.password}
      />
      <button className="button-primary w-full" disabled={pending}>
        {pending ? "Creating your account" : "Create account"}
      </button>
      <p className="text-soft">
        Already have an account?{" "}
        <Link href={withNext("/login", next)} className="text-link">
          Log in
        </Link>
      </p>
    </form>
  );
}
