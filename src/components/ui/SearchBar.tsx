"use client";

import { useId } from "react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

/** Search box for the card file. Filters as you type. */
export default function SearchBar({ value, onChange }: SearchBarProps) {
  const id = useId();

  return (
    <div className="relative w-full sm:max-w-sm" role="search">
      <label htmlFor={id} className="sr-only">
        Search contacts
      </label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Search by name or field"
        autoComplete="off"
        aria-label="Search contacts"
        className="field-control pr-10"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-sm text-lg text-muted hover:text-[#f5f0e8]"
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  );
}
