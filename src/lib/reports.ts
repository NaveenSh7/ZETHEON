/** What people can report about a sighting. Safe to import anywhere. */
export const REPORT_REASONS = [
  { id: "wrong_name", label: "Wrong name" },
  { id: "wrong_place", label: "Wrong place or date" },
  { id: "captive", label: "Not wild (a pet, or in a zoo)" },
  { id: "not_theirs", label: "Someone else’s photo" },
  { id: "unsuitable", label: "Offensive or unsuitable" },
  { id: "spam", label: "Spam or advertising" },
  { id: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["id"];

export const REPORT_REASON_IDS = REPORT_REASONS.map((reason) => reason.id) as [
  ReportReason,
  ...ReportReason[],
];

export function reportReasonLabel(id: string) {
  return REPORT_REASONS.find((reason) => reason.id === id)?.label ?? "Something else";
}

/** The note the team can leave when hiding a sighting, for the person who shared it. */
export const HIDE_REASON_MAX = 300;
