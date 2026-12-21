"use client";

import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { isAdded, onAdded, saveDraft } from "@/lib/draft";
import {
  MAX_PHOTO_BYTES,
  MAX_PHOTO_LABEL,
  PHOTO_TYPES,
  type Focus,
  type IdentifyError,
  type IdentifyResult,
} from "@/lib/identify";
import { ADD_SIGHTING } from "@/lib/paths";
import { CameraIcon, GalleryIcon } from "../icons";
import { Camera, type LivePosition } from "./camera";
import { IdentifyAnswer, NextStep } from "./identify-answer";
import { PhotoToTap } from "./photo-to-tap";

/** The photo being looked at, and what the camera recorded if it was taken here. */
type Shot = { photo: File; preview: string; live: { position: LivePosition | null } | null };

type Stage =
  | { name: "start" }
  | { name: "looking"; shot: Shot; focus: Focus | null }
  | { name: "answered"; shot: Shot; focus: Focus | null; result: IdentifyResult };

async function identify({ photo, live }: Shot, focus: Focus | null, signal: AbortSignal) {
  const body = new FormData();
  body.set("photo", photo);
  if (live) body.set("live", "1");
  if (live?.position) {
    for (const key of ["lat", "lng", "accuracy"] as const) {
      body.set(key, String(live.position[key]));
    }
  }
  if (focus) {
    body.set("focusX", focus.x.toFixed(4));
    body.set("focusY", focus.y.toFixed(4));
  }
  const response = await fetch("/api/identify", { method: "POST", body, signal });
  const answer = (await response.json().catch(() => null)) as IdentifyResult | IdentifyError | null;
  if (!answer || "error" in answer) throw new PhotoProblem(answer?.error);
  return answer;
}

class PhotoProblem extends Error {
  constructor(message = "Something went wrong at our end. Try again in a minute.") {
    super(message);
  }
}

export function IdentifyTool() {
  const router = useRouter();
  const [latest, setStage] = useState<Stage>({ name: "start" });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const request = useRef<AbortController | null>(null);

  // Wakes the AI if its server has gone to sleep, while the person picks a photo.
  useEffect(() => void fetch("/api/identify").catch(() => {}), []);

  // Next.js keeps this page, hidden, after someone moves on. Start afresh on the
  // way back if the photo has since been added to the map, and turn the camera off.
  const ticket = latest.name === "answered" ? latest.result.ticket : null;
  const done = useSyncExternalStore(
    onAdded,
    () => ticket !== null && isAdded(ticket),
    () => false,
  );
  const stage: Stage = done ? { name: "start" } : latest;
  useLayoutEffect(
    () => () => {
      setCameraOpen(false);
      setAdding(false);
    },
    [],
  );

  const look = async (shot: Shot, focus: Focus | null) => {
    const previous = stage;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setProblem(null);
    setStage({ name: "looking", shot, focus });
    try {
      const result = await identify(shot, focus, controller.signal);
      setStage({ name: "answered", shot, focus, result });
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(
        error instanceof PhotoProblem
          ? error.message
          : "We couldn’t reach Zetheon. Check your connection, then try again.",
      );
      // A failed second look shouldn't lose the first answer.
      setStage(
        previous.name === "answered" && previous.shot === shot ? previous : { name: "start" },
      );
    }
  };

  const begin = (photo: File, live: Shot["live"]) => {
    if (photo.size > MAX_PHOTO_BYTES) {
      setProblem(`That photo is over ${MAX_PHOTO_LABEL}. Choose a smaller one.`);
      return;
    }
    if (stage.name !== "start") URL.revokeObjectURL(stage.shot.preview);
    void look({ photo, preview: URL.createObjectURL(photo), live }, null);
  };

  const startOver = () => {
    request.current?.abort();
    if (stage.name !== "start") URL.revokeObjectURL(stage.shot.preview);
    setProblem(null);
    setStage({ name: "start" });
  };

  const add = async () => {
    if (stage.name !== "answered") return;
    setAdding(true);
    try {
      await saveDraft(stage.shot.photo, stage.result);
      startTransition(() => router.push(ADD_SIGHTING));
    } catch {
      setAdding(false);
      setProblem(
        "This browser wouldn’t let us keep your photo for the next step. Leave private browsing, or free up some space, then try again.",
      );
    }
  };

  return (
    <div>
      {cameraOpen && (
        <Camera
          onClose={() => setCameraOpen(false)}
          onShot={({ photo, position }) => {
            setCameraOpen(false);
            begin(photo, { position });
          }}
        />
      )}
      <div role="alert" className="empty:hidden">
        {problem && (
          <p className="mb-6 rounded-control bg-alert-pale px-4 py-3 font-medium text-alert">
            {problem}
          </p>
        )}
      </div>

      {stage.name === "start" ? (
        <Start onCamera={() => setCameraOpen(true)} onFile={(file) => begin(file, null)} />
      ) : (
        // On wide screens the invitation sits under the photo, where it's seen without scrolling;
        // on phones it follows the answer.
        <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
          <div className="lg:col-start-1 lg:row-start-1">
            <PhotoToTap
              src={stage.shot.preview}
              focus={stage.focus}
              busy={stage.name === "looking"}
              hint={stage.name === "looking" || stage.result.kind !== "offline"}
              onTap={(focus) => void look(stage.shot, focus)}
              onWhole={() => void look(stage.shot, null)}
            />
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {stage.name === "looking" ? (
              <Looking closer={stage.focus !== null} />
            ) : (
              <IdentifyAnswer
                key={stage.result.ticket}
                result={stage.result}
                adding={adding}
                onAdd={add}
                onRetry={() => void look(stage.shot, stage.focus)}
              />
            )}
          </div>
          {stage.name === "answered" && (
            <div className="lg:col-start-1 lg:row-start-2">
              <NextStep
                result={stage.result}
                live={stage.shot.live !== null}
                adding={adding}
                onAdd={add}
                onStartOver={startOver}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Start({ onCamera, onFile }: { onCamera: () => void; onFile: (file: File) => void }) {
  const id = useId();
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const [file] = event.dataTransfer.files;
        if (file) onFile(file);
      }}
      className={`rounded-control bg-deep px-5 py-10 text-white sm:px-10 sm:py-14 ${over ? "outline-4 outline-spark" : ""}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="button" onClick={onCamera} className="button-primary px-7 py-4.5 text-lg">
          <CameraIcon className="size-6" />
          Take a photo
        </button>
        <label
          htmlFor={id}
          className="inline-flex items-center justify-center gap-2 rounded-control border border-white/45 px-7 py-4.5 text-lg leading-none font-semibold hover:bg-white/10 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-spark"
        >
          <GalleryIcon className="size-6" />
          Choose from your gallery
          <input
            id={id}
            type="file"
            accept={PHOTO_TYPES}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Cleared so that choosing the same photo again still counts.
              event.target.value = "";
              if (file) onFile(file);
            }}
          />
        </label>
      </div>
      <p className="mt-6 max-w-xl text-white/85">
        You don’t need an account. Your photo is only used to find a name, and we don’t keep it
        unless you add it to the map.
      </p>
      <p className="mt-2 hidden max-w-xl text-white/85 lg:block">You can also drop a photo here.</p>
    </div>
  );
}

function Looking({ closer }: { closer: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="py-2">
      <p className="type-wide text-3xl sm:text-4xl">{closer ? "Looking closer" : "Looking"}</p>
      <div className="mt-5 h-1.5 max-w-sm overflow-hidden rounded-full bg-mist" aria-hidden="true">
        <div className="h-full w-1/3 animate-[sweep_1.4s_ease-in-out_infinite] rounded-full bg-primary" />
      </div>
      <p className="mt-5 max-w-md text-soft">
        {slow
          ? "Still going. The first photo after a quiet spell takes longer, while the AI wakes up."
          : "Comparing your photo with every species recorded in India."}
      </p>
    </div>
  );
}
