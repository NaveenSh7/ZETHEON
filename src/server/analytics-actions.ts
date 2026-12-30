"use server";

import { refresh } from "next/cache";
import { formatBytes, isCleanup } from "@/lib/analytics";
import { plural, todayInIndia } from "@/lib/records";
import { requireAdminAction } from "./admin";
import { deleteAnalytics } from "./analytics";

export type CleanupState = { error?: string; done?: string };

/** Deletes analytics data that the admin chose, to free disk space. */
export async function cleanUpAnalytics(
  _previous: CleanupState,
  formData: FormData,
): Promise<CleanupState> {
  await requireAdminAction();
  const choice = formData.get("choice");
  if (!isCleanup(choice)) return { error: "Choose what to delete." };
  if (formData.get("sure") !== "on") {
    return { error: "Tick the box to say you’re sure. Deleted data can’t be brought back." };
  }
  const { rows, freed } = await deleteAnalytics(choice, todayInIndia());
  refresh();
  if (rows === 0) return { done: "There was nothing to delete." };
  const space =
    freed === null
      ? ""
      : freed > 0
        ? ` The disk got ${formatBytes(freed)} back.`
        : " The database file is the same size, because so little was deleted.";
  return { done: `Deleted ${plural(rows, "row")}.${space}` };
}
