# Ember

**Every connection starts with a spark. Ember keeps it lit.**

For PhDs, postdocs and early-career professionals whose careers run on connections.

Ember is a resurrected Rolodex. It's a spinning card file for your advisors, committee members, collaborators, letter writers and conference contacts. Each card visibly cools as a relationship goes quiet, and Ember helps you write a warm follow-up that brings it back. Built for Kiroween 2026.

- **Live app:** https://ember-beta-fawn.vercel.app
- **Website:** https://keepitlit.tech

> **Screenshot placeholder:** a screenshot of the card file, showing cards from Glowing to Smoldering, goes here.
> Save it as `docs/screenshots/card-file.png`, then replace this note with `![The Ember card file](docs/screenshots/card-file.png)`.

## How it works

1. **Capture** a contact: who they are, where you met, what you talked about, what you promised and what they offered.
2. **Watch it age.** The card cools over time, based on how often that kind of contact should hear from you.
3. **Resurrect it.** Ember drafts a short, specific follow-up email from what's on the card.
4. **Send it.** Press "I sent it", and the card rekindles back to Glowing.

## Key features

- **A spinning card file.** Flip through your contacts like a real Rolodex, with the on-screen controls or the arrow keys.
- **Cards that age.** Each card moves through Glowing, Warm, Cooling, Smoldering and Ash. The state is worked out from the days since you last spoke and the threshold for that role. For example, an advisor cools faster than a conference contact. You can change the thresholds in Settings, or set one for a single card.
- **The Ashes.** Dormant contacts rest in their own view, and any of them can be brought back.
- **Resurrect.** An AI-drafted follow-up in three tones, built only from the card's own notes. Each draft is checked for facts that aren't on the card. If the AI is unavailable, Ember falls back to a built-in template.
- **A rekindle animation.** A spark lands on the ash, flames catch, and the card glows amber again. With reduced motion turned on, it fades instead.
- **Sample cards for first-time visitors.** Five labelled sample cards show every state from Glowing to Ash. One click on "Clear samples" removes them.
- **Private by design.** Contacts stay in your browser's local storage, and Ember has no account to create. Your API key stays on the server.
- **Accessible.** It works fully from the keyboard, has screen-reader labels and visible focus outlines, and fits phone-width screens.

## How Kiro was used

- **Specs.** Each feature started as a requirements document in `.kiro/specs/`. `card-file-core` covers the card file, aging and The Ashes. `resurrect` covers AI drafting and the rekindle animation. `card-decay` and `ai-capture` are planned for the next version.
- **Steering.** Files in `.kiro/steering/` give Kiro the product, the tech stack, the folder structure and the guardrails. The guardrails keep Ember focused on academic careers and rule certain words out of demo data. An `end-session` file wraps up each working session.
- **Hooks.** `.kiro/hooks/test-on-lib-save.json` runs the related tests every time a file in `src/lib` is saved, and explains any failure in plain English.
- **MCP through Context7.** `.kiro/settings/mcp.json` connects the Context7 server, so Kiro reads current library documentation (Next.js 16, React 19) instead of guessing.
- **A custom power.** `powers/academic-outreach` teaches Kiro how to write good academic follow-up emails: be specific, give before you ask, make one small ask, stay under 120 words, and never guilt-trip.
- **The demo-reviewer agent.** `.kiro/agents/demo-reviewer.json` is a read-only Kiro CLI agent that judges the app against the hackathon criteria. Its first report is in `docs/kiro-evidence/demo-review.md`, and this README is one of its fixes.
- **Property-based tests.** The Vitest suite uses `fast-check` to test rules across thousands of generated cases. Examples include card states always following the thresholds, the Resurrect button showing on the right cards, and drafts never inventing facts.

A dated log of what Kiro did is in `docs/kiro-evidence/log.md`.

## Run it locally

You need [Node.js](https://nodejs.org) 20.9 or later.

```bash
git clone https://github.com/ashleycgodwin/ember.git
cd ember
npm install
cp .env.example .env.local
npm run dev
```

Then open http://localhost:3000.

`.env.local` starts with `DEMO_MODE=true`, so Resurrect uses built-in example drafts and needs no API key. To get real AI drafts, set `DEMO_MODE=false` and add your own `ANTHROPIC_API_KEY`. Never commit `.env.local`.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Runs every test once |
| `npm run test:watch` | Re-runs tests as you edit |
| `npm run test:coverage` | Shows how much of the code the tests cover |
| `npm run lint` | Checks the code style |
| `npm run build` | Builds the production version |

## License

Ember is open source under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0).
