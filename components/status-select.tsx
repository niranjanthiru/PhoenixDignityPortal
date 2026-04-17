"use client";

import { ChipSelect, type ChipOption } from "@/components/chip-select";
import { CHIP_COLORS } from "@/lib/chip-colors";
import type { RequestStatusOption } from "@/lib/request-status-values";

const PENCIL = (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
    <path d="M2.7 14.76 1.43 17.92a.5.5 0 0 0 .65.65l3.15-1.26a4 4 0 0 0 1.35-.89L17.5 5.5a2.12 2.12 0 0 0-3-3L3.58 13.42a4 4 0 0 0-.89 1.34Z" />
  </svg>
);

export function StatusSelect({
  value,
  statuses,
  onChange,
  onEditList,
  ...props
}: {
  value: number | null;
  /** null while the list is loading. */
  statuses: RequestStatusOption[] | null;
  saving: boolean;
  onChange: (statusId: number) => void;
  onEditList: () => void;
  label: string;
  className?: string;
}) {
  if (!statuses) {
    return <span className="inline-block h-6 w-32 animate-pulse rounded-md bg-foreground/10" />;
  }

  const options: ChipOption[] = statuses.map((s) => ({
    value: String(s.id),
    label: s.name,
    style: CHIP_COLORS[s.color],
  }));
  // A status removed since the page loaded shows as the default.
  const current = statuses.find((s) => s.id === value) ?? statuses.find((s) => s.isDefault);

  return (
    <ChipSelect
      {...props}
      value={current ? String(current.id) : ""}
      options={options}
      onChange={(v) => onChange(Number(v))}
      footer={{ label: "Edit list", icon: PENCIL, onClick: onEditList }}
    />
  );
}
