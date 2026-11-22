import type { SelectHTMLAttributes } from "react";
import Field from "@/components/ui/Field";

interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "required"> {
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  required?: boolean;
  hint?: string;
  error?: string;
}

/** Dropdown with a visible label and an inline error slot */
export default function Select({
  label,
  options,
  required,
  hint,
  error,
  id,
  className = "",
  ...props
}: SelectProps) {
  return (
    <Field label={label} id={id} required={required} hint={hint} error={error}>
      {(control) => (
        <select {...control} {...props} className={`field-control ${className}`.trim()}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
