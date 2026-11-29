# academic-outreach (a Kiro power)

Best practices for warm, specific follow-up emails for PhDs and early-career researchers.

**The rules:** be specific, give before you ask, one small ask, under 120 words, no guilt-tripping, no generic "just checking in".

## What is inside

```
academic-outreach/
├── plugin.json                              the manifest Kiro reads
└── skills/follow-up-email/
    ├── SKILL.md                             the instructions
    ├── scripts/check-draft.sh               counts words and checks the rules (read-only)
    └── references/
        ├── tones.md                         three tones and a role guide
        ├── avoid-list.md                    phrases to avoid, with better wording
        ├── guardrails.md                    Ember's guardrails
        └── examples.md                      five worked examples
```

## Try it

After importing, ask Kiro things like:

- "Draft a follow-up to Dr. Okafor. We met at the history of science conference and she mentioned a postdoc."
- "Check this email against the outreach rules." (then paste it)
- "Rewrite this to be warmer and shorter."

## Notes

- No secrets, no network calls and no MCP servers. The script only reads the draft you give it.
- The rules match the Resurrect feature in the Ember app.
