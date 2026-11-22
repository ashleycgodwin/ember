import { useId, type ReactNode } from "react";

/** The accessibility wiring a form control needs, handed to whatever renders the control */
export interface FieldControlProps {
  id: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
  "aria-describedby"?: string;
}

interface FieldProps {
  label: string;
  /** Pass an id when the form needs to focus this field after a failed submit */
  id?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * Label + control + hint + error, wired together for screen readers.
 * Labels are always visible text, never placeholder-only.
 */
export default function Field({ label, id, required, hint, error, children }: FieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[#f5f0e8]">
        {label}
        {required && (
          <>
            <span aria-hidden="true" className="text-amber-300"> *</span>
            <span className="sr-only"> (required)</span>
          </>
        )}
      </label>

      {children({
        id: fieldId,
        "aria-invalid": error ? true : undefined,
        "aria-required": required ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}

      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
