import { STATUS, type SightingStatus } from "@/lib/records";
import {
  AgreedIcon,
  AiIcon,
  CheckedIcon,
  ImportedIcon,
  QuestionIcon,
  SuggestedIcon,
} from "./icons";

const ICONS = {
  needs_id: QuestionIcon,
  ai: AiIcon,
  suggested: SuggestedIcon,
  agreed: AgreedIcon,
  checked: CheckedIcon,
  imported: ImportedIcon,
};

/** How far a record's identification can be relied on. */
export function StatusBadge({ status }: { status: SightingStatus }) {
  const Icon = ICONS[status];
  return (
    <span
      className={`type-narrow inline-flex items-center gap-1 text-[0.95rem] ${status === "needs_id" ? "font-semibold text-alert" : "text-soft"}`}
    >
      <Icon className="size-4 shrink-0" />
      {STATUS[status].label}
    </span>
  );
}
