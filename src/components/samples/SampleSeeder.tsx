"use client";

import { useLayoutEffect } from "react";
import { seedSamplesIfFirstVisit } from "@/lib/samples";

/**
 * Adds the sample cards the first time someone opens Ember in this browser.
 * Runs before the first paint, so a new visitor never sees an empty card file flash by.
 * Renders nothing.
 */
export default function SampleSeeder() {
  useLayoutEffect(() => {
    seedSamplesIfFirstVisit();
  }, []);
  return null;
}
