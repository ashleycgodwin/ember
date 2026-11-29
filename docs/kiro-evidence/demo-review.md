# Demo review by the demo-reviewer agent

- **Date:** 2026-11-29
- **Agent:** `.kiro/agents/demo-reviewer.json` (read-only: it can read files and fetch web pages, but can't write files or run commands)
- **Kiro CLI version:** 3.7.1
- **Command:**
  ```
  kiro-cli chat --agent-engine v3 --agent demo-reviewer --no-interactive --trust-tools=web_fetch "Run the review"
  ```
- **Result:** Exited cleanly and changed no files.

The agent's review is below, copied word for word. The full terminal output, including tool calls, is at the end.

---

# Ember: Kiroween judge review

**Scope and limits.** I read the README, the layout metadata, and the main screens and components in the source: the card file, The Ashes, the contact form, the Resurrect panel and the Claude client. I did not read every file, so a banned word could still exist in a file I skipped. I fetched the live site once. The server returned only the shell ("Warming up the card file…"), because the app renders in the browser. I could not see the Rolodex, the card aging or the animation, so I scored Design from the code. This session has no shell, so I did not run the tests, which guardrails.md asks for. I changed no files.

**Guardrails check.** In what I read, the copy stays in academic fields (the form hint uses "astronomy, materials science, linguistics"). I found no banned words and no "expert network" framing. The API key is read from the server environment only, never from a `NEXT_PUBLIC_` variable.

## Scores

| Criterion | Score | Reason |
|---|---|---|
| Potential Impact | 6/10 | The audience is real and specific, but the data lives only in browser storage, so there are no accounts, no sync and no import, and the README gives a judge nothing about who is helped. |
| Technological Implementation | 8/10 | The AI path is careful: a server-side key, a shared 20-second deadline, mapped error codes, fact-checking of drafts and a template fallback. The test suite is large, with property tests, but I could not run it. |
| Design | 7/10 | Typewriter card names, a rekindle animation, reduced-motion support, focus handling and warm microcopy ("The Ashes are quiet") are strong. I could not see the main Rolodex, and the live site shows only a loading line before it renders. |
| Innovation/Idea | 8/10 | A Rolodex that ages and a "resurrect" action tied to AI drafting is a memorable fit for the Kiroween theme, and "The Ashes" is a good idea. |
| Presentation | 3/10 | The README is two lines with no demo, screenshots, setup or Kiro-usage story. The live site shows a blank loading state to anyone without JavaScript, and to a crawler. |

## Top 5 fixes, easiest first

1. **Write the README.** Include a one-line pitch, the tagline, a screenshot or GIF, the live link, the core loop (capture, age, AI draft, rekindle) and run instructions. Add a short section on how Kiro's steering, specs and hooks shaped the build. This is the largest gain for the least work.
2. **Rename the two buttons on each Ashes row.** "Resurrect" opens a panel titled "Rekindle {name}", and a second button on the same row is also called "Rekindle". Use clear labels such as "Draft a message" and "Mark as touched". The product doc says the loop is draft, send, resurrect, so the word should mean one thing.
3. **Preload demo data for first-time visitors.** A judge who opens the site sees an empty, loading file. Offer "Load sample cards" with contacts in physics, humanities, and so on, spread across all five states. Keep the examples inside the guardrail fields. This shows the aging effect in 10 seconds.
4. **Replace the loading line with real content.** Server-render the tagline, the subhead and a static picture of the card stack. The page currently shows only "Warming up the card file…". That also improves the link preview and what a judge sees on first load.
5. **Address the data-persistence gap.** Add a one-click export and import (JSON or CSV) as a quick step, or sign-in with sync for a bigger one. Say plainly in the README and the UI that contacts are stored in the browser only. This raises Impact and removes the risk of a judge losing their data.

I could not confirm that `claude-haiku-5-5` is a valid model ID. If the ID is wrong, the AI path would fall back to the template silently. Test that on the live site before judging day.

---

## Full terminal output

```text
[sandbox] Sandbox is off; network policy is not enforced by the local sandbox.
[sandbox] Sandbox is off; network policy is not enforced by the local sandbox.
I'll start with the live site and the README.
[tool] Fetch URL
[tool] status: InProgress
[tool] Read File
[tool] status: InProgress
[tool] status: Completed
[tool] status: Completed
[tool] Tool Load
[tool] status: Completed
[tool] Code Intelligence
[tool] status: Completed
[tool] Read File
[tool] status: InProgress
[tool] Read File
[tool] status: InProgress
[tool] Read File
[tool] status: InProgress
[tool] status: Completed
[tool] status: Completed
[tool] status: Completed
[tool] Read File
[tool] status: InProgress
[tool] Read File
[tool] status: InProgress
[tool] Read File
[tool] status: InProgress
[tool] status: Completed
[tool] status: Completed
[tool] status: Completed
# Ember: Kiroween judge review

**Scope and limits.** I read the README, the layout metadata, and the main screens and components in the source: the card file, The Ashes, the contact form, the Resurrect panel and the Claude client. I did not read every file, so a banned word could still exist in a file I skipped. I fetched the live site once. The server returned only the shell ("Warming up the card file…"), because the app renders in the browser. I could not see the Rolodex, the card aging or the animation, so I scored Design from the code. This session has no shell, so I did not run the tests, which guardrails.md asks for. I changed no files.

**Guardrails check.** In what I read, the copy stays in academic fields (the form hint uses "astronomy, materials science, linguistics"). I found no banned words and no "expert network" framing. The API key is read from the server environment only, never from a `NEXT_PUBLIC_` variable.

## Scores

| Criterion | Score | Reason |
|---|---|---|
| Potential Impact | 6/10 | The audience is real and specific, but the data lives only in browser storage, so there are no accounts, no sync and no import, and the README gives a judge nothing about who is helped. |
| Technological Implementation | 8/10 | The AI path is careful: a server-side key, a shared 20-second deadline, mapped error codes, fact-checking of drafts and a template fallback. The test suite is large, with property tests, but I could not run it. |
| Design | 7/10 | Typewriter card names, a rekindle animation, reduced-motion support, focus handling and warm microcopy ("The Ashes are quiet") are strong. I could not see the main Rolodex, and the live site shows only a loading line before it renders. |
| Innovation/Idea | 8/10 | A Rolodex that ages and a "resurrect" action tied to AI drafting is a memorable fit for the Kiroween theme, and "The Ashes" is a good idea. |
| Presentation | 3/10 | The README is two lines with no demo, screenshots, setup or Kiro-usage story. The live site shows a blank loading state to anyone without JavaScript, and to a crawler. |

## Top 5 fixes, easiest first

1. **Write the README.** Include a one-line pitch, the tagline, a screenshot or GIF, the live link, the core loop (capture, age, AI draft, rekindle) and run instructions. Add a short section on how Kiro's steering, specs and hooks shaped the build. This is the largest gain for the least work.
2. **Rename the two buttons on each Ashes row.** "Resurrect" opens a panel titled "Rekindle {name}", and a second button on the same row is also called "Rekindle". Use clear labels such as "Draft a message" and "Mark as touched". The product doc says the loop is draft, send, resurrect, so the word should mean one thing.
3. **Preload demo data for first-time visitors.** A judge who opens the site sees an empty, loading file. Offer "Load sample cards" with contacts in physics, humanities, and so on, spread across all five states. Keep the examples inside the guardrail fields. This shows the aging effect in 10 seconds.
4. **Replace the loading line with real content.** Server-render the tagline, the subhead and a static picture of the card stack. The page currently shows only "Warming up the card file…". That also improves the link preview and what a judge sees on first load.
5. **Address the data-persistence gap.** Add a one-click export and import (JSON or CSV) as a quick step, or sign-in with sync for a bigger one. Say plainly in the README and the UI that contacts are stored in the browser only. This raises Impact and removes the risk of a judge losing their data.

I could not confirm that `claude-haiku-5-5` is a valid model ID. If the ID is wrong, the AI path would fall back to the template silently. Test that on the live site before judging day.
```
