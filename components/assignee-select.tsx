"use client";

import { ChipSelect, type ChipOption } from "@/components/chip-select";
import type { Assignee } from "@/lib/assignee-values";
import { CHIP_COLORS } from "@/lib/chip-colors";

const PENCIL = (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
    <path d="M2.7 14.76 1.43 17.92a.5.5 0 0 0 .65.65l3.15-1.26a4 4 0 0 0 1.35-.89L17.5 5.5a2.12 2.12 0 0 0-3-3L3.58 13.42a4 4 0 0 0-.89 1.34Z" />
  </svg>
);

const UNASSIGNED_OPTION: ChipOption = {
  value: "",
  label: "Unassigned",
  className: "border border-dashed border-foreground/25 text-muted",
};

export function AssigneeSelect({
  value,
  assignees,
  onChange,
  onEditList,
  ...props
}: {
  value: number | null;
  /** null while the list is loading. */
  assignees: Assignee[] | null;
  saving: boolean;
  onChange: (assigneeId: number | null) => void;
  onEditList: () => void;
  label: string;
  className?: string;
}) {
  if (!assignees) {
    return <span className="inline-block h-6 w-24 animate-pulse rounded-md bg-foreground/10" />;
  }

  const options: ChipOption[] = [
    UNASSIGNED_OPTION,
    ...assignees.map((a) => ({ value: String(a.id), label: a.name, style: CHIP_COLORS[a.color] })),
  ];

  return (
    <ChipSelect
      {...props}
      // Someone removed from the list shows as unassigned.
      value={value !== null && assignees.some((a) => a.id === value) ? String(value) : ""}
      options={options}
      onChange={(v) => onChange(v ? Number(v) : null)}
      footer={{ label: "Edit list", icon: PENCIL, onClick: onEditList }}
    />
  );
}
