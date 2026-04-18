"use client";

import { ChipSelect, type ChipOption } from "@/components/chip-select";
import { CHIP_COLORS } from "@/lib/chip-colors";

const OPTIONS: ChipOption[] = [
  { value: "", label: "Not printed", className: "border border-dashed border-foreground/25 text-muted" },
  { value: "printed", label: "Printed", style: CHIP_COLORS.green },
];

/** Whether a request has been printed; set automatically when it's printed from the app. */
export function PrintedSelect({
  printed,
  onChange,
  ...props
}: {
  printed: boolean;
  saving: boolean;
  onChange: (printed: boolean) => void;
  label: string;
  className?: string;
}) {
  return (
    <ChipSelect
      {...props}
      value={printed ? "printed" : ""}
      options={OPTIONS}
      onChange={(v) => onChange(v === "printed")}
    />
  );
}
