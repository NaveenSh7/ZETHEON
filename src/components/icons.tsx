import type { SVGProps } from "react";

function Icon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  );
}

export const QuestionIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <circle cx="10" cy="10" r="7.5" />
    <path d="M7.8 8a2.3 2.3 0 1 1 3.4 2c-.8.5-1.2.9-1.2 1.7M10 14.2v.1" />
  </Icon>
);

export const SuggestedIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="m4.500 10.500 3.600 3.600 7.400-8" />
  </Icon>
);

export const AgreedIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="m1.800 10.500 3.400 3.600 7-8M9.300 13.600l.6.500 7.600-8" />
  </Icon>
);

/** A shield with a tick, for names Zetheon's team has set. */
export const CheckedIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M10 2.500 4 4.800v4.600c0 3.600 2.500 6.300 6 8.100 3.500-1.800 6-4.500 6-8.100V4.800z" />
    <path d="m7.300 10 1.900 1.900 3.600-3.900" />
  </Icon>
);

export const ImportedIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M8 4.500H4.500v11h11V12M11.500 3.500h5v5M16 4l-7 7" />
  </Icon>
);

export const ApproximateIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <circle cx="10" cy="10" r="7.500" strokeDasharray="2.600 3" />
    <circle cx="10" cy="10" r="1.200" fill="currentColor" />
  </Icon>
);

/** A viewfinder, for names that came from a photo alone. */
export const AiIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M3 7V4.500A1.500 1.500 0 0 1 4.500 3H7M13 3h2.500A1.500 1.500 0 0 1 17 4.500V7M17 13v2.500a1.500 1.500 0 0 1-1.500 1.500H13M7 17H4.500A1.500 1.500 0 0 1 3 15.500V13" />
    <circle cx="10" cy="10" r="2.200" fill="currentColor" stroke="none" />
  </Icon>
);

export const CameraIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M2.500 7A1.500 1.500 0 0 1 4 5.500h1.900l1.300-2h5.600l1.300 2H16A1.500 1.500 0 0 1 17.500 7v7.500A1.500 1.500 0 0 1 16 16H4a1.500 1.500 0 0 1-1.500-1.500Z" />
    <circle cx="10" cy="10.500" r="2.900" />
  </Icon>
);

export const GalleryIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <rect x="2.500" y="3.500" width="15" height="13" rx="1.500" />
    <path d="m3 14 4-4 3.200 3.200L13 10.500l4.300 4" />
    <circle cx="12.500" cy="7.300" r="1" fill="currentColor" stroke="none" />
  </Icon>
);

export const SearchIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <circle cx="8.800" cy="8.800" r="5.300" />
    <path d="m13 13 4 4" />
  </Icon>
);

export const CloseIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="m5 5 10 10M15 5 5 15" />
  </Icon>
);

export const LocateIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <circle cx="10" cy="10" r="5" />
    <path d="M10 2v3M10 15v3M2 10h3M15 10h3" />
  </Icon>
);

export const MenuIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M3 6h14M3 10h14M3 14h14" />
  </Icon>
);

export const SettingsIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon strokeWidth={1.5} {...props}>
    <path d="M8.7 4.4L8.8 2.2L11.2 2.2L11.3 4.4L13.0 5.2L14.7 3.6L16.4 5.3L14.8 7.0L15.6 8.7L17.8 8.8L17.8 11.2L15.6 11.3L14.8 13.0L16.4 14.7L14.7 16.4L13.0 14.8L11.3 15.6L11.2 17.8L8.8 17.8L8.7 15.6L7.0 14.8L5.3 16.4L3.6 14.7L5.2 13.0L4.4 11.3L2.2 11.2L2.2 8.8L4.4 8.7L5.2 7.0L3.6 5.3L5.3 3.6L7.0 5.2Z" />
    <circle cx="10" cy="10" r="2.4" />
  </Icon>
);

export const HeartIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M10 16.5S3 12.4 3 7.6A3.6 3.6 0 0 1 10 6a3.6 3.6 0 0 1 7 1.6c0 4.8-7 8.9-7 8.9Z" />
  </Icon>
);

/** Two sheets, one on top of the other, for map layers. */
/** A round speech bubble with its tail at the bottom left. */
export const CommentIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M7.04 16.34A7 7 0 1 0 3.66 12.96L3 17Z" />
  </Icon>
);

/** An eye, crossed out: hidden from the site. */
export const HiddenIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M2.5 10c1.7-3.1 4.3-4.8 7.5-4.8s5.8 1.7 7.5 4.8c-1.7 3.1-4.3 4.8-7.5 4.8S4.2 13.1 2.5 10Z" />
    <circle cx="10" cy="10" r="2.2" />
    <path d="m3.5 3.5 13 13" />
  </Icon>
);

export const LayersIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="m10 3 7.500 4L10 11 2.500 7 10 3ZM2.500 10.500 10 14.500l7.500-4M2.500 14 10 18l7.500-4" />
  </Icon>
);

export const FlagIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M4.5 17.5V3M4.5 3.5h9.300l-2 3.500 2 3.500H4.5" />
  </Icon>
);

export const PlayIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M6.500 4.500v11l9-5.500-9-5.500Z" fill="currentColor" />
  </Icon>
);

export const PauseIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M7 4.500v11M13 4.500v11" strokeWidth={2.6} />
  </Icon>
);

/** A box with an arrow leaving it upwards. */
export const ShareIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <path d="M10 12.5V3m0 0L6.5 6.5M10 3l3.5 3.5M6 9.5H5a1.5 1.5 0 0 0-1.5 1.5v4.5A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5V11A1.5 1.5 0 0 0 15 9.5h-1" />
  </Icon>
);

/** A padlock, for private communities. */
export const LockIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <rect x="4" y="9" width="12" height="8.5" rx="1.5" />
    <path d="M6.75 9V6.5a3.25 3.25 0 0 1 6.5 0V9" />
  </Icon>
);

/** Two people, for members. */
export const PeopleIcon = (props: SVGProps<SVGSVGElement>) => (
  <Icon {...props}>
    <circle cx="7.5" cy="7" r="2.75" />
    <path d="M2.5 16.5a5 5 0 0 1 10 0" />
    <path d="M12.5 4.4a2.75 2.75 0 0 1 0 5.2M14.5 12a5 5 0 0 1 3 4.5" />
  </Icon>
);
