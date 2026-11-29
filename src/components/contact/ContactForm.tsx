"use client";

import { useId, useState, type FormEvent } from "react";
import type { Contact, ContactInput, RecruiterMode, RoleType } from "@/types/contact";
import {
  RECRUITER_MODES,
  RECRUITER_MODE_LABELS,
  ROLE_LABELS,
  ROLE_TYPES,
} from "@/types/contact";
import { todayISO } from "@/lib/contacts";
import { getRoleThreshold, isValidThresholdDays, MAX_THRESHOLD_DAYS } from "@/lib/thresholds";
import { useThresholds } from "@/hooks/useThresholds";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";

interface ContactFormProps {
  /** Pass an existing contact to edit it; leave out to add a new one */
  initialValues?: Contact;
  submitLabel?: string;
  onSubmit: (data: ContactInput) => void;
  onCancel: () => void;
}

/** Everything is text while someone is typing; we convert on submit */
interface FormValues {
  name: string;
  institution: string;
  field: string;
  roleType: RoleType;
  recruiterMode: RecruiterMode | "";
  whereMet: string;
  dateMet: string;
  lastContactDate: string;
  notes: string;
  promised: string;
  offered: string;
  thresholdOverride: string;
}

type Errors = Partial<Record<keyof FormValues, string>>;

/** Order the fields appear on screen: used to focus the first problem */
const FIELD_ORDER: Array<keyof FormValues> = [
  "name",
  "roleType",
  "recruiterMode",
  "institution",
  "field",
  "whereMet",
  "dateMet",
  "lastContactDate",
  "notes",
  "promised",
  "offered",
  "thresholdOverride",
];

function toValues(contact?: Contact): FormValues {
  return {
    name: contact?.name ?? "",
    institution: contact?.institution ?? "",
    field: contact?.field ?? "",
    roleType: contact?.roleType ?? "advisor_pi",
    recruiterMode: contact?.recruiterMode ?? "",
    whereMet: contact?.whereMet ?? "",
    dateMet: contact?.dateMet ?? "",
    // New cards start with today's date (REQ-4.2)
    lastContactDate: contact?.lastContactDate ?? todayISO(),
    notes: contact?.notes ?? "",
    promised: contact?.promised ?? "",
    offered: contact?.offered ?? "",
    thresholdOverride:
      contact?.thresholdOverride != null ? String(contact.thresholdOverride) : "",
  };
}

function validate(values: FormValues): Errors {
  const errors: Errors = {};
  if (values.name.trim() === "") {
    errors.name = "Please enter a name.";
  }
  if (values.roleType === "hiring_manager_recruiter" && values.recruiterMode === "") {
    errors.recruiterMode =
      "Pick a mode so Ember knows how often to nudge you about this contact.";
  }
  if (values.lastContactDate === "") {
    errors.lastContactDate = "Please choose the date you last connected.";
  }
  if (values.thresholdOverride.trim() !== "") {
    const days = Number(values.thresholdOverride);
    if (!isValidThresholdDays(days)) {
      errors.thresholdOverride = `Enter a whole number of days from 1 to ${MAX_THRESHOLD_DAYS}, or leave it blank.`;
    }
  }
  return errors;
}

const optional = (text: string): string | undefined => {
  const trimmed = text.trim();
  return trimmed === "" ? undefined : trimmed;
};

export default function ContactForm({
  initialValues,
  submitLabel = "Save contact",
  onSubmit,
  onCancel,
}: ContactFormProps) {
  const uid = useId();
  const { config } = useThresholds();
  const [values, setValues] = useState<FormValues>(() => toValues(initialValues));
  const [errors, setErrors] = useState<Errors>({});

  const fieldId = (key: keyof FormValues) => `${uid}-${key}`;
  const isRecruiter = values.roleType === "hiring_manager_recruiter";

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
    // Clear a field's error as soon as the person starts fixing it
    setErrors((previous) => (previous[key] ? { ...previous, [key]: undefined } : previous));
  }

  const defaultDays = isRecruiter
    ? values.recruiterMode
      ? getRoleThreshold(values.roleType, values.recruiterMode, config)
      : undefined
    : getRoleThreshold(values.roleType, undefined, config);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const found = validate(values);
    const firstProblem = FIELD_ORDER.find((key) => found[key]);
    if (firstProblem) {
      setErrors(found);
      // Move focus to the first thing that needs fixing
      const target =
        firstProblem === "recruiterMode"
          ? `${fieldId("recruiterMode")}-${RECRUITER_MODES[0]}`
          : fieldId(firstProblem);
      requestAnimationFrame(() => document.getElementById(target)?.focus());
      return;
    }

    onSubmit({
      name: values.name.trim(),
      institution: optional(values.institution),
      field: optional(values.field),
      roleType: values.roleType,
      recruiterMode: isRecruiter && values.recruiterMode ? values.recruiterMode : undefined,
      whereMet: optional(values.whereMet),
      dateMet: values.dateMet === "" ? undefined : values.dateMet,
      notes: optional(values.notes),
      promised: optional(values.promised),
      offered: optional(values.offered),
      lastContactDate: values.lastContactDate,
      thresholdOverride:
        values.thresholdOverride.trim() === ""
          ? undefined
          : Number(values.thresholdOverride),
    });
  }

  const errorCount = Object.values(errors).filter(Boolean).length;

  return (
    <form onSubmit={handleSubmit} noValidate className="ember-panel flex flex-col gap-5 p-5 sm:p-6">
      <p className="text-faint text-sm">
        Fields marked <span className="text-amber-300">*</span> are required.
      </p>

      {errorCount > 0 && (
        <p role="alert" className="rounded-sm border border-red-300 p-3 text-sm text-red-200">
          {errorCount === 1
            ? "One thing needs a quick look before saving."
            : `${errorCount} things need a quick look before saving.`}
        </p>
      )}

      <Input
        id={fieldId("name")}
        label="Name"
        required
        value={values.name}
        onChange={(e) => set("name", e.target.value)}
        error={errors.name}
        autoComplete="off"
      />

      <div className="grid gap-5 sm:grid-cols-2">
        <Input
          id={fieldId("institution")}
          label="Their institution"
          value={values.institution}
          onChange={(e) => set("institution", e.target.value)}
          hint="Where they work or study."
          autoComplete="off"
        />
        <Input
          id={fieldId("field")}
          label="Field"
          value={values.field}
          onChange={(e) => set("field", e.target.value)}
          hint="For example: astronomy, materials science, linguistics"
          autoComplete="off"
        />
      </div>

      <Select
        id={fieldId("roleType")}
        label="Role type"
        required
        value={values.roleType}
        onChange={(e) => set("roleType", e.target.value as RoleType)}
        options={ROLE_TYPES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
      />

      {isRecruiter && (
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={errors.recruiterMode ? `${fieldId("recruiterMode")}-error` : undefined}
        >
          <legend className="mb-1 text-sm font-medium">
            Mode
            <span aria-hidden="true" className="text-amber-300"> *</span>
            <span className="sr-only"> (required)</span>
          </legend>
          {RECRUITER_MODES.map((mode) => (
            <label key={mode} className="flex cursor-pointer items-center gap-3 text-sm">
              <input
                id={`${fieldId("recruiterMode")}-${mode}`}
                type="radio"
                name={`${uid}-recruiterMode`}
                value={mode}
                checked={values.recruiterMode === mode}
                onChange={() => set("recruiterMode", mode)}
                className="h-4 w-4 accent-amber-500"
              />
              <span>
                {RECRUITER_MODE_LABELS[mode]}
                <span className="text-muted">
                  {" "}
                  (default {getRoleThreshold("hiring_manager_recruiter", mode, config)} days)
                </span>
              </span>
            </label>
          ))}
          {errors.recruiterMode && (
            <p id={`${fieldId("recruiterMode")}-error`} className="text-sm text-red-300">
              {errors.recruiterMode}
            </p>
          )}
        </fieldset>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Input
          id={fieldId("whereMet")}
          label="Where we met"
          value={values.whereMet}
          onChange={(e) => set("whereMet", e.target.value)}
          autoComplete="off"
        />
        <Input
          id={fieldId("dateMet")}
          label="Date met"
          type="date"
          value={values.dateMet}
          onChange={(e) => set("dateMet", e.target.value)}
        />
      </div>

      <Input
        id={fieldId("lastContactDate")}
        label="Last contact date"
        type="date"
        required
        value={values.lastContactDate}
        onChange={(e) => set("lastContactDate", e.target.value)}
        error={errors.lastContactDate}
      />

      <Textarea
        id={fieldId("notes")}
        label="Notes"
        rows={4}
        value={values.notes}
        onChange={(e) => set("notes", e.target.value)}
      />

      <div className="grid gap-5 sm:grid-cols-2">
        <Textarea
          id={fieldId("promised")}
          label="What I promised"
          rows={2}
          value={values.promised}
          onChange={(e) => set("promised", e.target.value)}
        />
        <Textarea
          id={fieldId("offered")}
          label="What they offered"
          rows={2}
          value={values.offered}
          onChange={(e) => set("offered", e.target.value)}
        />
      </div>

      <Input
        id={fieldId("thresholdOverride")}
        label="Custom threshold (days)"
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_THRESHOLD_DAYS}
        step={1}
        value={values.thresholdOverride}
        onChange={(e) => set("thresholdOverride", e.target.value)}
        error={errors.thresholdOverride}
        hint={
          defaultDays !== undefined
            ? `How many days before this card starts to cool. Leave blank to use the default for this role (${defaultDays} days).`
            : "How many days before this card starts to cool. Leave blank to use the default for this role."
        }
      />

      <div className="flex flex-wrap gap-3 pt-2">
        <Button type="submit">{submitLabel}</Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
