"use client";

import { useId, useState, type FormEvent } from "react";
import type { ThresholdConfig } from "@/types/settings";
import {
  DEFAULT_THRESHOLDS,
  MAX_THRESHOLD_DAYS,
  THRESHOLD_FIELDS,
  isValidThresholdDays,
} from "@/lib/thresholds";
import { useThresholds } from "@/hooks/useThresholds";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";

type Draft = Record<keyof ThresholdConfig, string>;
type Errors = Partial<Record<keyof ThresholdConfig, string>>;

function toDraft(config: ThresholdConfig): Draft {
  const draft = {} as Draft;
  for (const { key } of THRESHOLD_FIELDS) draft[key] = String(config[key]);
  return draft;
}

/** Where users set how many days each kind of connection can go quiet */
export default function SettingsForm() {
  const uid = useId();
  const { config, update, reset } = useThresholds();
  const [draft, setDraft] = useState<Draft>(() => toDraft(config));
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState("");
  const [confirmingReset, setConfirmingReset] = useState(false);

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const found: Errors = {};
    const numbers = {} as ThresholdConfig;
    for (const { key } of THRESHOLD_FIELDS) {
      const days = Number(draft[key]);
      if (draft[key].trim() === "" || !isValidThresholdDays(days)) {
        found[key] = `Enter a whole number of days from 1 to ${MAX_THRESHOLD_DAYS}.`;
      } else {
        numbers[key] = days;
      }
    }

    const firstProblem = THRESHOLD_FIELDS.find(({ key }) => found[key]);
    if (firstProblem) {
      setErrors(found);
      setStatus("");
      requestAnimationFrame(() =>
        document.getElementById(`${uid}-${firstProblem.key}`)?.focus()
      );
      return;
    }

    update(numbers);
    setErrors({});
    setStatus("Settings saved.");
  }

  function handleReset() {
    reset();
    setDraft(toDraft(DEFAULT_THRESHOLDS));
    setErrors({});
    setStatus("Defaults restored.");
    setConfirmingReset(false);
  }

  return (
    <form onSubmit={handleSave} noValidate className="ember-panel flex flex-col gap-5 p-5 sm:p-6">
      <p className="text-muted">
        Choose how many days can pass before each kind of connection starts to cool.
        You can also set a custom number on any single card from its Edit page.
      </p>

      <div className="flex flex-col gap-5">
        {THRESHOLD_FIELDS.map(({ key, label }) => (
          <Input
            key={key}
            id={`${uid}-${key}`}
            label={label}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_THRESHOLD_DAYS}
            step={1}
            value={draft[key]}
            onChange={(e) => {
              setDraft((previous) => ({ ...previous, [key]: e.target.value }));
              setErrors((previous) => ({ ...previous, [key]: undefined }));
              setStatus("");
            }}
            error={errors[key]}
            hint={`days (default ${DEFAULT_THRESHOLDS[key]})`}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button type="submit">Save settings</Button>
        <Button variant="secondary" onClick={() => setConfirmingReset(true)}>
          Reset to defaults
        </Button>
      </div>

      <p role="status" className="min-h-5 text-sm text-amber-200">
        {status}
      </p>

      <Modal
        open={confirmingReset}
        title="Reset to defaults?"
        onClose={() => setConfirmingReset(false)}
      >
        <p className="text-muted">
          Every number on this page goes back to Ember&rsquo;s starting values. Custom
          numbers on individual cards are kept.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={handleReset}>Yes, reset</Button>
          <Button variant="secondary" onClick={() => setConfirmingReset(false)}>
            Cancel
          </Button>
        </div>
      </Modal>
    </form>
  );
}
