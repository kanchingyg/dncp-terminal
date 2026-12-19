"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";

export interface PickOption {
  value: string;
  label: string;
}

/** Terminal-styled single select: ui-sdk Select with a flat trigger and a dense list. */
export function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly PickOption[];
  onChange: (value: string) => void;
}) {
  return (
    <Select
      items={options.map((o) => ({ value: o.value, label: o.label }))}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger aria-label={label} className="pick-trigger">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="pick-list">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="pick-item">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
