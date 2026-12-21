"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

type FieldProps = { label: string; hint?: ReactNode; error?: string };

function describe(id: string, hint: ReactNode, error: string | undefined) {
  return [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

function Wrapper({
  id,
  label,
  hint,
  error,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="-mt-0.5 mb-2 text-[0.95rem] text-soft">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-[0.95rem] font-medium text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, hint, error, ...props }: FieldProps & ComponentProps<"input">) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        className="field"
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(id, hint, error)}
        {...props}
      />
    </Wrapper>
  );
}

export function TextArea({
  label,
  hint,
  error,
  ...props
}: FieldProps & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        rows={4}
        className="field"
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(id, hint, error)}
        {...props}
      />
    </Wrapper>
  );
}

export function FormError({ children }: { children?: string }) {
  return (
    <div role="alert" className="empty:hidden">
      {children && (
        <p className="rounded-control bg-alert-pale px-4 py-3 font-medium text-alert">{children}</p>
      )}
    </div>
  );
}
