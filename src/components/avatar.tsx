import Image from "next/image";

const SIZES = {
  sm: "size-6 text-[0.7rem]",
  md: "size-9 text-sm",
  lg: "size-16 text-xl",
  xl: "size-24 text-3xl sm:size-44 sm:text-5xl lg:size-48",
} as const;
const PIXELS = { sm: 24, md: 36, lg: 64, xl: 192 } as const;

/** Up to two letters, from the first and last words of a name. */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)!] : words.slice(0, 1);
  return letters.map((word) => [...word][0]?.toUpperCase() ?? "").join("") || "?";
}

/** A person's photo, or their initials when they haven't added one. */
export function Avatar({
  name,
  url,
  size = "md",
  square = false,
  className = "",
}: {
  name: string;
  url: string | null | undefined;
  size?: keyof typeof SIZES;
  /** A rounded square instead of a circle, for the big photo on a profile. */
  square?: boolean;
  className?: string;
}) {
  const shape = `${SIZES[size]} shrink-0 ${square ? "rounded-control" : "rounded-full"} ${className}`;
  if (url) {
    return (
      <Image
        src={url}
        alt=""
        width={PIXELS[size]}
        height={PIXELS[size]}
        unoptimized
        // The big one sits at the top of a profile, so don't make it wait.
        loading={size === "xl" ? "eager" : undefined}
        className={`${shape} bg-mist object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${shape} type-wide grid place-items-center bg-primary leading-none text-white`}
    >
      {initials(name)}
    </span>
  );
}
