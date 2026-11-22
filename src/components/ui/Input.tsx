import type { InputHTMLAttributes } from "react";
import Field from "@/components/ui/Field";

interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "required"> {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
}

/** Text, number or date input with a visible label and an inline error slot */
export default function Input({
  label,
  required,
  hint,
  error,
  id,
  className = "",
  ...props
}: InputProps) {
  return (
    <Field label={label} id={id} required={required} hint={hint} error={error}>
      {(control) => (
        <input {...control} {...props} className={`field-control ${className}`.trim()} />
      )}
    </Field>
  );
}
