---
name: follow-up-email
description: Write or review warm, specific follow-up emails for PhD students, postdocs and early-career researchers writing to advisors, PIs, committee members, mentors, collaborators, letter writers, conference contacts or hiring managers. Use when drafting, rewriting or checking a follow-up, reconnecting, congratulations, thank-you or "sending what I promised" email. Enforces: be specific, give before you ask, one small ask, under 120 words, no guilt-tripping, no generic "just checking in".
---

# Follow-up emails for researchers

Write short, warm, specific emails that a busy academic can answer in one line.

## The six rules

1. **Be specific.** Open with one concrete detail from the card or the conversation: their talk, paper, dataset, question, or something they said. Use only details you were given.
2. **Give before you ask.** Lead with something of value: real congratulations on a named occasion, a useful finding, a resource or introduction the user supplied, thanks tied to something they did, or the thing the user promised.
3. **One small ask.** One request that is easy to say yes or no to, with an easy out. For example: "Would 15 minutes in the next few weeks work?" Never stack asks.
4. **Under 120 words.** The body is 119 words or fewer, counting the greeting and sign-off. The subject is one line, 60 characters or fewer, and is not counted.
5. **No guilt-tripping.** Never apologise for silence, say how long it has been, or say they have not replied. Reconnecting is an opportunity, not a debt.
6. **No generic check-ins.** No "just checking in", "wanted to check in", "touching base", "circling back", "hope you are doing well" (or any "hope you are well" pleasantry) or "stay connected". Open with the specific detail instead. The full list is in `references/avoid-list.md`.

## Before you write

1. Read `references/guardrails.md`. If the workspace has `.kiro/steering/guardrails.md`, read that too. It wins on any conflict.
2. Collect the facts you were given: the person's name and title, how the user knows them, what they talked about, what the user promised, what they offered, any real occasion to congratulate, and which tone is wanted. Use only these facts.

## Write an email

1. Choose the tone: quick check-in, congratulations, or sending what I promised. See `references/tones.md`. If unsure, use quick check-in.
2. Choose the give and the one ask that fit the relationship. The role guide in `references/tones.md` has ideas.
3. Draft in this order: greeting, a specific opening, the give, the one ask with an easy out, a short sign-off. Do not add a sender name unless the user gave one.
4. Check the draft with the script below. Fix every FAIL and run it again until it says PASS. Look at every WARN.
5. Reply with the subject, the email body, and one line: "Word count: N. Give: ... Ask: ...". Offer to change the tone.

`references/examples.md` has finished emails and a before-and-after rewrite.

## Check a draft with the script

Write the draft with "Subject: ..." on the first line, a blank line, then the email. From this skill's folder, run:

```sh
sh scripts/check-draft.sh draft.txt
```

You can also pipe the draft in with `cat draft.txt | sh scripts/check-draft.sh`. The script only reads. It counts body words the same way Ember does (split on whitespace, greeting and sign-off included) and checks the subject length, banned words, generic openers, guilt or pressure phrasing, links and leftover placeholders. If you cannot run scripts, count the words and check the rules by hand.

## Review an email the user already wrote

1. Run the script, then compare the email with the six rules.
2. Tell the user in plain English which rules pass and which do not, one line each.
3. Give a rewrite that keeps their voice and facts and fixes only what failed. Show its word count. Never add facts they did not give.

## When details are missing

- Ask for one missing detail (best of all, something specific they remember), or write the lightest honest version and say what is missing.
- Never invent a date, paper, award, event, promise or quote. Never leave [brackets] in the email.
- Do not include links, email addresses or attachments unless the user supplied them. Do not claim anything is attached.

## Style

- Warm, plain and polite. Match the formality of the relationship: use Dr. or Prof. unless they have already used a first name with the user.
- One idea per sentence. At most one exclamation mark. Plain text only.
- Cut filler such as "I hope this is useful" after you have already given them something.
