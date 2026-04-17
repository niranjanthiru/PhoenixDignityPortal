// Validation for saving an editable dropdown list (statuses or the delivery
// list). Shared with the browser, so this can't import anything server-only.
import { isChipColor, type ChipColor } from "@/lib/chip-colors";

export const MAX_OPTION_NAME_LENGTH = 40;
export const MAX_OPTIONS = 100;

export type OptionDraft = { id?: number; name: string; color: ChipColor; isDefault?: boolean };

/**
 * Checks a PUT body's list, returning the cleaned items or an error message.
 * With `requireDefault`, exactly one item must be the default.
 */
export function parseOptionList(
  list: unknown,
  { requireDefault = false } = {},
): OptionDraft[] | string {
  if (!Array.isArray(list)) return "The list is missing";
  if (list.length === 0) return "The list needs at least one item";
  if (list.length > MAX_OPTIONS) return `The list can have at most ${MAX_OPTIONS} items`;

  const items: OptionDraft[] = [];
  const names = new Set<string>();
  for (const raw of list) {
    const name = typeof raw?.name === "string" ? raw.name.trim() : "";
    if (!name) return "Every item needs a name";
    if (name.length > MAX_OPTION_NAME_LENGTH) {
      return `Names can be at most ${MAX_OPTION_NAME_LENGTH} characters`;
    }
    if (names.has(name.toLowerCase())) return `"${name}" is in the list twice`;
    names.add(name.toLowerCase());
    if (!isChipColor(raw.color)) return `"${name}" has an unknown colour`;
    if (raw.id !== undefined && !(Number.isInteger(raw.id) && raw.id > 0)) {
      return `"${name}" has an invalid id`;
    }
    items.push({ id: raw.id, name, color: raw.color, isDefault: raw.isDefault === true });
  }
  if (requireDefault && items.filter((i) => i.isDefault).length !== 1) {
    return "Choose exactly one default";
  }
  return items;
}
