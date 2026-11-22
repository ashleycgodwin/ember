import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-sm border px-4 py-2 " +
  "text-sm font-semibold tracking-wide transition-colors duration-150 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS: Record<ButtonVariant, string> = {
  // amber with dark ink: strong contrast
  primary: "border-amber-400 bg-amber-500 text-stone-950 hover:bg-amber-400",
  secondary:
    "border-[rgba(245,240,232,0.55)] bg-transparent text-[#f5f0e8] hover:bg-[rgba(245,240,232,0.1)]",
  danger: "border-red-300 bg-red-900 text-red-50 hover:bg-red-800",
};

/** Class names for anything that should look like a button (e.g. a Link) */
export function buttonClasses(variant: ButtonVariant = "primary", extra = ""): string {
  return `${BASE} ${VARIANTS[variant]} ${extra}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export default function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return <button type={type} className={buttonClasses(variant, className)} {...props} />;
}
