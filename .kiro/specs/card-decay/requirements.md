Status: planned for the next version. Not built for Kiroween 2026. Current decay and The Ashes behavior is covered by the card-file-core spec.

# Requirements Document

## Introduction

Card decay is how an Ember contact card shows the health of a relationship. The longer the time since last contact, compared with how often that kind of contact should be nurtured, the more the card visibly cools: from a bright amber glow, through a fading glow and a smoky red edge, to grey and cracked ash in The Ashes. Logging a contact rekindles the card to Glowing.

This spec does three things:

1. It defines the card state rules as a pure function, `getCardState(card, today)`.
2. It defines the look of each of the five states.
3. It defines accessibility and performance rules for those looks.

**This spec replaces the state bands in the existing `card-file-core` spec (REQ-3.1) and in `src/lib/aging.ts`.** `card-file-core` used these bands, where T is the card's threshold:

| State | Old band (replaced) | New band (this spec) |
|---|---|---|
| Glowing | less than 0.5 T | less than 0.5 T (unchanged) |
| Warm | 0.5 T to less than T | 0.5 T to less than T (unchanged) |
| Cooling | T to less than 2 T | T to less than 1.5 T |
| Smoldering | 2 T to less than 3 T | 1.5 T up to and including 2 T |
| Ash | 3 T and beyond | more than 2 T |

The fixed day table in `.kiro/steering/structure.md` (Glowing 0 to 14 days, Warm 15 to 30, and so on) is superseded. State depends on each card's own threshold, not on fixed day counts. The Ashes rule (REQ-7.4 in `card-file-core`) keeps working but now uses the new Ash band, so contacts reach The Ashes sooner than before.

Tone for all copy: warm, a little spooky, never guilt-trippy. A cooling card is an opportunity to reconnect, not a failure.

### Exact boundary rules

Let T be the card's active threshold in whole days, and let D be the whole calendar days since last contact. All comparisons use exact arithmetic on D and T, with no rounding.

| State | Rule |
|---|---|
| Glowing | D < 0.5 T |
| Warm | 0.5 T <= D < T |
| Cooling | T <= D < 1.5 T |
| Smoldering | 1.5 T <= D <= 2 T |
| Ash | D > 2 T |

Exactly 200% of the threshold is Smoldering, because the request defines Ash as "more than 200%". The other boundaries (50%, 100%, 150%) belong to the later, cooler state.

Worked example with T = 14: Glowing 0 to 6 days, Warm 7 to 13, Cooling 14 to 20, Smoldering 21 to 28, Ash 29 and beyond.

Worked example with T = 15: Glowing 0 to 7 days, Warm 8 to 14, Cooling 15 to 22, Smoldering 23 to 30, Ash 31 and beyond.

## Glossary

- **Ember**: The Rolodex-style web app for PhDs and early-career professionals.
- **Card**: A contact record shown as an index card in the card file.
- **Card_State**: One of five computed labels for a card: Glowing, Warm, Cooling, Smoldering or Ash. It is never saved. It is worked out each time a card is shown.
- **State_Calculator**: The pure function `getCardState` that returns the Card_State. Pure means the same inputs always give the same answer, and the function reads no clock, storage or settings by itself.
- **Active_Threshold**: The number of days (T) that governs one card. It is the card's own custom threshold if set, otherwise the global default for the card's role (and recruiter mode) from Settings. It is resolved by `getActiveThreshold` in `src/lib/thresholds.ts`.
- **Threshold_Config**: The global per-role default thresholds saved from the Settings screen. The State_Calculator takes it as an explicit input so the dependency is visible.
- **Days_Since_Contact**: The whole number of calendar days from the card's last contact date to today. A last contact date in the future counts as 0 days.
- **Today**: The date handed to the State_Calculator by its caller. The State_Calculator never reads the real clock.
- **Log_Interaction**: The action that records a new contact with a person (email, coffee, conference wave). It is the `logInteraction` function in `src/lib/contacts.ts`.
- **Card_Visual**: The look of a card for its Card_State: glow, colour, particles and surface texture.
- **Spark**: A small glowing particle that drifts upward from a Glowing card.
- **Smoke_Wisp**: A thin curl of smoke that drifts above a Smoldering card.
- **State_Badge**: The text label on a card that names its Card_State, for example "Cooling".
- **Reduced_Motion**: The user's operating-system setting that asks apps to limit animation (the CSS `prefers-reduced-motion` setting).
- **Card_File**: The main Rolodex view of cards that are not Ash.
- **The_Ashes**: The view at `/ashes` that lists Ash cards. Ash cards can be brought back.
- **WCAG_AA**: The Web Content Accessibility Guidelines 2.1 Level AA. For text it requires a contrast ratio of at least 4.5 to 1, or 3 to 1 for large text.

## Requirements

### Requirement 1: Compute card state with a pure function

**User Story:** As a developer, I want card state worked out by one pure function, so that every screen agrees on a card's state and the rules are easy to test.

#### Acceptance Criteria

1. THE State_Calculator SHALL accept a card, the Threshold_Config and Today as inputs and return exactly one Card_State: Glowing, Warm, Cooling, Smoldering or Ash.
2. THE State_Calculator SHALL obtain the Active_Threshold by calling `getActiveThreshold` with the card and the Threshold_Config.
3. THE State_Calculator SHALL obtain Days_Since_Contact from the card's last contact date and Today.
4. THE State_Calculator SHALL read no real clock, browser storage or network resource.
5. WHEN the State_Calculator is called twice with equal inputs, THE State_Calculator SHALL return the same Card_State both times.
6. WHEN the State_Calculator is called, THE State_Calculator SHALL leave the card and the Threshold_Config unchanged.
7. THE System SHALL compute Card_State each time a card is shown and SHALL NOT write Card_State to `localStorage` or any other store.
8. THE State_Calculator SHALL live in `src/lib/aging.ts` so that all callers use one definition.

### Requirement 2: Replace the old state bands with the new bands

**User Story:** As the founder, I want cards to cool on a schedule that matches how relationships fade, so that I am nudged at a useful time.

#### Acceptance Criteria

1. WHEN Days_Since_Contact is less than 0.5 times the Active_Threshold, THE State_Calculator SHALL return Glowing.
2. WHEN Days_Since_Contact is at least 0.5 times the Active_Threshold and less than the Active_Threshold, THE State_Calculator SHALL return Warm.
3. WHEN Days_Since_Contact is at least the Active_Threshold and less than 1.5 times the Active_Threshold, THE State_Calculator SHALL return Cooling.
4. WHEN Days_Since_Contact is at least 1.5 times the Active_Threshold and at most 2 times the Active_Threshold, THE State_Calculator SHALL return Smoldering.
5. WHEN Days_Since_Contact is more than 2 times the Active_Threshold, THE State_Calculator SHALL return Ash.
6. WHEN Days_Since_Contact is exactly 2 times the Active_Threshold, THE State_Calculator SHALL return Smoldering.
7. THE State_Calculator SHALL apply the bands in this requirement in place of the bands in REQ-3.1 of the `card-file-core` spec, and the `card-file-core` documentation and tests SHALL be updated to match.
8. WHEN the last contact date is later than Today, THE State_Calculator SHALL treat Days_Since_Contact as 0 and return Glowing.
9. FOR ALL integer Active_Thresholds from 1 to 3650 and all whole-number Days_Since_Contact values, THE State_Calculator SHALL return exactly one Card_State, and the result SHALL never move to a warmer state as Days_Since_Contact increases (monotonic ordering property).
10. WHEN the Active_Threshold is 14, THE State_Calculator SHALL return Glowing for 6 days, Warm for 7 and 13 days, Cooling for 14 and 20 days, Smoldering for 21 and 28 days, and Ash for 29 days.
11. WHEN the Active_Threshold is 15, THE State_Calculator SHALL return Glowing for 7 days, Warm for 8 days, Cooling for 22 days, Smoldering for 23 and 30 days, and Ash for 31 days.
12. THE System SHALL NOT use the fixed day table in `.kiro/steering/structure.md` to decide Card_State, and that steering file SHALL be updated to describe the per-threshold bands in this spec.

### Requirement 3: Use each card's own role threshold

**User Story:** As a postdoc, I want an advisor card to cool faster than a conference contact card, so that closer relationships get attention sooner.

#### Acceptance Criteria

1. WHERE a card has a custom threshold set, THE State_Calculator SHALL use the custom threshold as the Active_Threshold.
2. WHERE a card has no custom threshold, THE State_Calculator SHALL use the global default for the card's role from the Threshold_Config as the Active_Threshold.
3. WHERE a card has the Hiring Manager / Recruiter role, THE State_Calculator SHALL use the default for the card's recruiter mode as the Active_Threshold.
4. WHEN the user changes a global default in Settings, THE System SHALL show the new Card_State on every card without a custom threshold at the next time the card is shown.
5. WHEN two cards have the same last contact date and different Active_Thresholds, THE System SHALL show each card in the Card_State that matches its own Active_Threshold.
6. IF the Active_Threshold resolves to a value that is not a whole number from 1 to 3650, THEN THE State_Calculator SHALL fall back to the default threshold for the card's role from `DEFAULT_THRESHOLDS` in `src/lib/thresholds.ts`.

### Requirement 4: Logging a contact rekindles the card

**User Story:** As a PhD student, I want to log that I just spoke with someone and see their card light up again, so that reaching out feels rewarding.

#### Acceptance Criteria

1. WHEN the user chooses Log Interaction on a card, THE System SHALL set the card's last contact date to today's date through `logInteraction` in `src/lib/contacts.ts`.
2. WHEN the last contact date has been set to today, THE State_Calculator SHALL return Glowing for that card.
3. WHEN the user logs an interaction on a card in any state, including Ash, THE System SHALL show the card as Glowing without a page reload.
4. WHEN the user logs an interaction on an Ash card, THE System SHALL remove the card from The_Ashes and show the card in the Card_File.
5. WHEN the user logs an interaction, THE System SHALL save the new last contact date so that the card is still Glowing after a page refresh on the same day.
6. WHEN the user logs an interaction, THE System SHALL leave every other field of the card unchanged except the updated time stamp.
7. WHEN a card is rekindled, THE System SHALL show a short, encouraging message such as "Rekindled. This connection is glowing again."

### Requirement 5: Glowing visual

**User Story:** As a user, I want a freshly connected card to look warm and alive, so that a healthy relationship is clear at a glance.

#### Acceptance Criteria

1. WHILE a card is Glowing, THE System SHALL show the card with a bright amber glow around its edge.
2. WHILE a card is Glowing, THE System SHALL show Sparks that drift upward from the card and fade out.
3. WHILE a card is Glowing, THE System SHALL show a State_Badge reading "Glowing".
4. WHILE a card is Glowing and Reduced_Motion is on, THE System SHALL show the bright amber glow as a still image and SHALL NOT animate Sparks.

### Requirement 6: Warm visual

**User Story:** As a user, I want a recently touched card to look softly lit, so that I can tell it is still in good shape.

#### Acceptance Criteria

1. WHILE a card is Warm, THE System SHALL show the card with an amber glow that is visibly softer than the Glowing glow.
2. WHILE a card is Warm, THE System SHALL show a State_Badge reading "Warm".
3. WHILE a card is Warm, THE System SHALL show no Sparks.

### Requirement 7: Cooling visual

**User Story:** As a user, I want a card to fade as the relationship goes quiet, so that I feel a gentle nudge to reconnect.

#### Acceptance Criteria

1. WHILE a card is Cooling, THE System SHALL show the card with a glow that fades as Days_Since_Contact grows from the Active_Threshold toward 1.5 times the Active_Threshold.
2. WHILE a card is Cooling, THE System SHALL shift the card colour from warm tones toward grey as Days_Since_Contact grows from the Active_Threshold toward 1.5 times the Active_Threshold.
3. WHILE a card is Cooling, THE System SHALL show a State_Badge reading "Cooling".
4. WHILE a card is Cooling, THE System SHALL show copy that frames the card as an opportunity, such as "A good moment to say hello."
5. WHILE a card is Cooling, THE System SHALL show no Sparks and no Smoke_Wisps.

### Requirement 8: Smoldering visual

**User Story:** As a user, I want a fading card to look like glowing coals, so that I notice the contacts that need attention soon.

#### Acceptance Criteria

1. WHILE a card is Smoldering, THE System SHALL show the card with a faint red edge.
2. WHILE a card is Smoldering, THE System SHALL show Smoke_Wisps that drift upward from the card and fade out.
3. WHILE a card is Smoldering, THE System SHALL show a State_Badge reading "Smoldering".
4. WHILE a card is Smoldering, THE System SHALL show copy that frames the card as a chance to rekindle, such as "Still a spark here. Reach out while it's warm."
5. WHILE a card is Smoldering and Reduced_Motion is on, THE System SHALL show the faint red edge and SHALL NOT animate Smoke_Wisps.

### Requirement 9: Ash visual and The Ashes

**User Story:** As a user, I want contacts that have gone fully quiet to rest in The Ashes, so that my card file stays focused and I can still bring anyone back.

#### Acceptance Criteria

1. WHILE a card is Ash, THE System SHALL show the card grey, with no glow, and with a cracked surface texture.
2. WHILE a card is Ash, THE System SHALL show a State_Badge reading "Ash".
3. WHEN a card's Card_State is Ash, THE System SHALL list the card in The_Ashes at `/ashes` and SHALL NOT list the card in the Card_File.
4. WHEN the user opens The_Ashes, THE System SHALL show every Ash card with a way to log an interaction.
5. WHILE The_Ashes has no cards, THE System SHALL show a friendly empty message such as "Nothing here yet. Every connection is still glowing."
6. WHILE a card is in The_Ashes, THE System SHALL show copy that frames the card as retrievable, such as "Resting in the ashes. One message can bring this connection back."
7. WHEN the user searches in the Card_File, THE System SHALL exclude Ash cards from the results and SHALL leave The_Ashes unchanged.
8. WHEN the Card_State of a card changes to Ash because time has passed, THE System SHALL move the card from the Card_File to The_Ashes the next time either view is shown.

### Requirement 10: Accessible state display

**User Story:** As a user with low vision, colour blindness or a motion sensitivity, I want card states that I can read and understand without relying on colour or animation, so that Ember works for me.

#### Acceptance Criteria

1. THE System SHALL show a State_Badge with the Card_State name as text on every card in every state.
2. THE System SHALL expose the Card_State name to screen readers on every card.
3. THE System SHALL meet a text contrast ratio of at least 4.5 to 1 (WCAG_AA) between all card text and its background in all five Card_States, including Cooling at every point of its fade and Ash.
4. THE System SHALL meet a contrast ratio of at least 3 to 1 between the State_Badge border or icon and its background in all five Card_States.
5. WHILE Reduced_Motion is on, THE System SHALL show no drifting Sparks, no drifting Smoke_Wisps and no other moving effects on cards, and SHALL show a still glow or edge for each state that has one.
6. WHILE Reduced_Motion is off, THE System SHALL keep every moving effect from covering or moving behind card text.
7. THE System SHALL keep every Sparks, Smoke_Wisps and glow layer out of the keyboard focus order and hidden from screen readers.
8. THE System SHALL keep a visible keyboard focus outline on every card in every Card_State.

### Requirement 11: Performance with many cards

**User Story:** As a user with a large network, I want the card file to stay smooth, so that decorative effects never slow me down.

#### Acceptance Criteria

1. THE System SHALL animate Sparks and Smoke_Wisps using only properties that do not trigger page layout (transform and opacity).
2. WHILE the Card_File shows more than one card at a time, THE System SHALL animate Sparks and Smoke_Wisps only on cards that are visible on screen.
3. WHEN the Card_File holds 200 cards, THE System SHALL show the card file within 200 ms of navigation to the page, in line with REQ-10.4 of `card-file-core`.
4. THE System SHALL cap the number of Sparks on a single Glowing card at 8 and the number of Smoke_Wisps on a single Smoldering card at 4.
5. WHEN the browser tab is hidden, THE System SHALL pause card animations.

### Requirement 12: Automated test coverage of decay rules

**User Story:** As the founder, I want automated tests that guard the decay rules, so that a future change cannot quietly change when cards cool.

#### Acceptance Criteria

1. THE System SHALL include automated tests that check the State_Calculator at each boundary: 0.5 T minus 1 day, 0.5 T, T minus 1 day, T, 1.5 T minus 1 day, 1.5 T, 2 T and 2 T plus 1 day, for at least one even and one odd threshold.
2. THE System SHALL include an automated property test showing that Card_State never becomes warmer as Days_Since_Contact increases for any threshold from 1 to 3650.
3. THE System SHALL include an automated test showing that the State_Calculator returns the same result for equal inputs and does not change its inputs.
4. THE System SHALL include an automated test showing that the State_Calculator gives the same result no matter what the real current date is, because Today is always passed in.
5. THE System SHALL include an automated test showing that a custom threshold takes priority over the role default.
6. THE System SHALL include an automated test showing that `logInteraction` makes a card Glowing from each of the other four states.
7. THE System SHALL include an automated test showing that a card in each Card_State renders a State_Badge with the matching text.
8. THE System SHALL include an automated test showing that Ash cards appear in The_Ashes and not in the Card_File, and that the same card at exactly 2 T appears in the Card_File and not in The_Ashes.

### Requirement 13: Hand-testable checks in the browser

**User Story:** As the non-technical founder, I want to check each state by hand, so that I can trust the decay without reading code.

#### Acceptance Criteria

1. WHEN the founder adds an Advisor / PI contact (threshold 14 days) with last contact 3 days ago, THE System SHALL show the card as Glowing with an amber glow, drifting Sparks and a "Glowing" badge.
2. WHEN the founder sets the last contact date to 10 days ago on that card, THE System SHALL show the card as Warm with a softer glow and a "Warm" badge.
3. WHEN the founder sets the last contact date to 17 days ago, THE System SHALL show the card as Cooling, partly faded and greyer, with a "Cooling" badge.
4. WHEN the founder sets the last contact date to 25 days ago, THE System SHALL show the card as Smoldering with a faint red edge, Smoke_Wisps and a "Smoldering" badge.
5. WHEN the founder sets the last contact date to 28 days ago, THE System SHALL still show the card as Smoldering in the Card_File.
6. WHEN the founder sets the last contact date to 29 days ago, THE System SHALL show the card grey and cracked in The_Ashes and not in the Card_File.
7. WHEN the founder chooses Log Interaction on the Ash card, THE System SHALL show the card as Glowing in the Card_File and not in The_Ashes.
8. WHEN the founder turns on the operating-system reduced motion setting and reloads, THE System SHALL show still glows and edges with no drifting Sparks or Smoke_Wisps.
9. THE System SHALL use only example contacts from the allowed academic fields (physics, chemistry, materials science, earth and environmental science, ecology and evolution, plant biology, astronomy, math, computer science, engineering, social sciences, humanities) in demo data and copy.
10. THE System SHALL use warm, encouraging copy on every state and SHALL NOT use the words KOL, key opinion leader, HCP, pharma, medical, clinical, patient, MSL or medical affairs.
