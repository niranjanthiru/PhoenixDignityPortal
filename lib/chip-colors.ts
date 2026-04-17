// Shared with the browser, so this can't import anything server-only.

/**
 * Chip colours for the editable dropdown lists: Google Sheets' dropdown
 * presets plus the custom colours used in the sheet. Keys are stored in the
 * database.
 */
export const CHIP_COLORS = {
  gray: { background: "#e8eaed", color: "#000000" },
  red: { background: "#ffcfc9", color: "#b10202" },
  orange: { background: "#ffc8aa", color: "#753800" },
  yellow: { background: "#ffe5a0", color: "#473822" },
  green: { background: "#d4edbc", color: "#11734b" },
  cyan: { background: "#c6dbe1", color: "#215a6c" },
  blue: { background: "#bfe1f6", color: "#0a53a8" },
  purple: { background: "#e6cff2", color: "#5a3286" },
  "dark-gray": { background: "#3d3d3d", color: "#ffffff" },
  "dark-red": { background: "#b10202", color: "#ffcfc9" },
  "dark-orange": { background: "#753800", color: "#ffc8aa" },
  "dark-yellow": { background: "#473822", color: "#ffe5a0" },
  "dark-green": { background: "#11734b", color: "#d4edbc" },
  "dark-cyan": { background: "#215a6c", color: "#c6dbe1" },
  "dark-blue": { background: "#0a53a8", color: "#bfe1f6" },
  "dark-purple": { background: "#5a3286", color: "#e6cff2" },
  peach: { background: "#eebf9e", color: "#000000" },
  pink: { background: "#f1a9d4", color: "#000000" },
  mint: { background: "#a9eb9f", color: "#000000" },
  rose: { background: "#b26b64", color: "#000000" },
  amber: { background: "#e8912e", color: "#000000" },
  magenta: { background: "#e03fc8", color: "#000000" },
} as const;

export type ChipColor = keyof typeof CHIP_COLORS;

export const CHIP_COLOR_KEYS = Object.keys(CHIP_COLORS) as ChipColor[];

export function isChipColor(value: unknown): value is ChipColor {
  return typeof value === "string" && Object.hasOwn(CHIP_COLORS, value);
}

/** An item in an editable dropdown list (a status, or a delivery assignee). */
export type ListOption = { id: number; name: string; color: ChipColor };
