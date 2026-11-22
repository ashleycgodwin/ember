import type { TextareaHTMLAttributes } from "react";
import Field from "@/components/ui/Field";

interface TextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "required"> {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
}

/** Multi-line text box with a visible label and an inline error slot */
export default function Textarea({
  label,
  required,
  hint,
  error,
  id,
  className = "",
  rows = 3,
  ...props
}: TextareaProps) {
  return (
    <Field label={label} id={id} required={required} hint={hint} error={error}>
      {(control) => (
        <textarea
          {...control}
          {...props}
          rows={rows}
          className={`field-control ${className}`.trim()}
        />
      )}
    </Field>
  );
}
