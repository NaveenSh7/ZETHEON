"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="shell py-24">
      <h1 className="type-wide text-4xl sm:text-5xl">This page didn’t load</h1>
      <p className="mt-3 max-w-lg text-lg text-soft">
        Something went wrong on our side. Nothing you shared has been lost.
      </p>
      <button type="button" onClick={retry} className="button-primary mt-6">
        Try again
      </button>
    </div>
  );
}
