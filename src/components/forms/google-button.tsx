/** Google's sign-in button, as its brand rules describe it: the coloured G on a plain button. */
export function GoogleButton({ next }: { next: string }) {
  const href = `/auth/google${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}`;
  return (
    <div className="mb-6">
      {/* A plain link, because this leaves the site for Google's own page. */}
      <a href={href} className="button-quiet w-full gap-3 py-3 text-base">
        <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"
          />
          <path
            fill="#FBBC05"
            d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"
          />
        </svg>
        Continue with Google
      </a>
      <p className="mt-6 flex items-center gap-3 text-[0.95rem] text-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        or use your email
      </p>
    </div>
  );
}

const PROBLEMS: Record<string, string> = {
  "google-off": "Logging in with Google isn’t available yet. Use your email instead.",
  "google-cancelled": "Google login was cancelled. Try again, or use your email.",
  "google-failed": "Google login didn’t work. Try again, or use your email.",
  "google-password":
    "There’s already a Zetheon account with this Google email. Log in with your email and password instead.",
};

export function GoogleProblem({ error }: { error: unknown }) {
  const message = typeof error === "string" ? PROBLEMS[error] : undefined;
  if (!message) return null;
  return (
    <div role="alert" className="mb-6 rounded-control bg-alert-pale px-4 py-3 text-alert">
      <p className="font-medium">{message}</p>
      {error === "google-off" && process.env.NODE_ENV === "development" && (
        <p className="mt-1 text-[0.95rem]">
          Running this yourself? Fill in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env, then
          restart npm run dev.
        </p>
      )}
    </div>
  );
}
