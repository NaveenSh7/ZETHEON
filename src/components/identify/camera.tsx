"use client";

import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../icons";

export type LivePosition = { lat: number; lng: number; accuracy: number };
export type LiveShot = { photo: File; position: LivePosition | null };

/** A fix older than this may be from before the person walked over to the animal. */
const FRESH_MS = 60_000;
const LAST_CHANCE_MS = 8_000;

type ZoomRange = { min: number; max: number; step: number };
type Fix = LivePosition & { at: number };

function explain(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "Zetheon isn’t allowed to use your camera. Allow it in your browser’s settings, or choose a photo from your gallery instead.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "This device doesn’t seem to have a camera. Choose a photo from your gallery instead.";
  }
  return "The camera couldn’t start. Close other apps that use it, then try again.";
}

const toFix = ({ coords }: GeolocationPosition): Fix => ({
  lat: Number(coords.latitude.toFixed(5)),
  lng: Number(coords.longitude.toFixed(5)),
  accuracy: coords.accuracy,
  at: Date.now(),
});

/**
 * Takes a photo inside the page. The camera app can't be used for this: browsers
 * remove the location from its photos, and can't say whether a photo is new.
 */
export function Camera({
  onShot,
  onClose,
}: {
  onShot: (shot: LiveShot) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const fix = useRef<Fix | null>(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [zoom, setZoom] = useState<ZoomRange | null>(null);
  const [place, setPlace] = useState<"finding" | "off" | number>("finding");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem(
          window.isSecureContext
            ? "This browser can’t use the camera. Choose a photo from your gallery instead."
            : "Browsers only allow the camera on secure (https) pages. Choose a photo from your gallery instead.",
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 4096 },
            height: { ideal: 2160 },
          },
        });
        if (stopped || !video.current) return stream.getTracks().forEach((item) => item.stop());
        [track.current] = stream.getVideoTracks();
        // Zoom isn't in TypeScript's list yet, and only some phones offer it.
        const range = (track.current.getCapabilities?.() as { zoom?: ZoomRange } | undefined)?.zoom;
        if (range && range.max > range.min) setZoom(range);
        video.current.srcObject = stream;
        await video.current.play();
        setReady(true);
      } catch (error) {
        if (!stopped) setProblem(explain(error));
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((item) => item.stop());
    };
  }, []);

  useEffect(() => {
    if (!navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        fix.current = toFix(position);
        setPlace(position.coords.accuracy);
      },
      () => {
        if (!fix.current) setPlace("off");
      },
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  const findPosition = () =>
    new Promise<LivePosition | null>((resolve) => {
      const current = fix.current;
      if (current && Date.now() - current.at < FRESH_MS) return resolve(current);
      if (!navigator.geolocation || place === "off") return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (position) => resolve(toFix(position)),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: LAST_CHANCE_MS },
      );
    });

  const shoot = async () => {
    const source = video.current;
    if (!source?.videoWidth) return;
    setBusy(true);
    const canvas = document.createElement("canvas");
    canvas.width = source.videoWidth;
    canvas.height = source.videoHeight;
    canvas.getContext("2d")!.drawImage(source, 0, 0);
    source.pause();
    const [blob, position] = await Promise.all([
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.93)),
      findPosition(),
    ]);
    if (!blob) {
      setBusy(false);
      setProblem("The photo couldn’t be saved. Try again.");
      return;
    }
    onShot({ photo: new File([blob], "live.jpg", { type: "image/jpeg" }), position });
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Take a photo"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-deeper text-white backdrop:bg-deeper"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <p role="status" className="text-[0.95rem] text-white/85">
            {problem
              ? ""
              : place === "finding"
                ? "Finding your location"
                : place === "off"
                  ? "Location is off. You can mark the spot on a map afterwards."
                  : `Location found, to within ${Math.max(1, Math.round(place)).toLocaleString("en-IN")} m`}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="grid size-11 shrink-0 place-items-center rounded-control hover:bg-white/10"
          >
            <CloseIcon className="size-6" />
          </button>
        </div>

        <div className="relative min-h-0 flex-1">
          <video
            ref={video}
            playsInline
            muted
            aria-label="Camera view"
            className={`size-full object-contain ${problem ? "invisible" : ""}`}
          />
          {problem && (
            <div role="alert" className="absolute inset-0 grid place-items-center p-6">
              <div className="max-w-md text-center text-lg">
                <p>{problem}</p>
                <button type="button" onClick={onClose} className="button-primary mt-5">
                  Go back
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-4 px-6 pt-4 pb-8">
          {zoom && !problem && (
            <label className="flex w-full max-w-sm items-center gap-3">
              <span>Zoom</span>
              <input
                type="range"
                min={zoom.min}
                max={zoom.max}
                step={zoom.step || 0.1}
                defaultValue={zoom.min}
                className="w-full accent-spark"
                onChange={(event) =>
                  void track.current
                    ?.applyConstraints({
                      advanced: [{ zoom: Number(event.target.value) } as MediaTrackConstraintSet],
                    })
                    .catch(() => {})
                }
              />
            </label>
          )}
          <button
            type="button"
            onClick={shoot}
            disabled={!ready || busy || problem !== null}
            className="group flex flex-col items-center gap-2 font-medium disabled:opacity-50"
          >
            <span className="grid size-18 place-items-center rounded-full border-4 border-white">
              <span className="size-13 rounded-full bg-white group-hover:bg-spark" />
            </span>
            {busy ? "Saving" : "Take photo"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
