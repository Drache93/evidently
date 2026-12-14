# Plain-English rules: requirements

## What was asked

Copied verbatim from the conversation on 2026-12-14.

> rules are understandable without deep understanding of implementation. Should be relatively understandable by PMs
>
> thoughts?

The reply proposed four steps; the user then asked to start:

> start on the plain-English rules

> oh we need to use evidently to make evidently, that seems obvious no?

The steps proposed, in the reply's words (for context: steps 1 and 2 are this feature, 3 and 4 come later):

1. Add a "Means" column to the contract's Events table (`msg.applied` → "the mac saves a message").
2. Render each check as a plain-English sentence, from those meanings. Show it in `evidently rules`, the manifest and the PR's evidence block, under the title.
3. Explain failures in the same words.
4. Make lint and the contract skill hold titles to a PM standard: an outcome a user or the business would notice, no event names or code identifiers.

The point of generating the words from the check, rather than writing them by hand: a hand-written description can drift from what the check tests; words generated from the check can't, and a PM who sees them disagree with the title has found exactly the gap they are there to find.

## Proposed acceptance criteria

The user gave none; these need confirming.

**AC1:** A contract's Events table can give each event a meaning in plain words, in a column headed Means.

**AC2:** Every check is put into plain words, generated from the check itself, never written by hand: every clause and every event in it.

**AC3:** The words say exactly what the check tests, no more and no less: its scope (each time X, from then on), each clause (at least once, exactly once, never, never until, only after, how many times), the fields it matches on, the actor and negation.

**AC4:** An event with no meaning still reads, by its name; an event with a meaning is always described by it.

**AC5:** The words appear where people read rules: the manifest, the PR's evidence block, and on the command line. A rule with no check (a gap) has no words, because nothing checks it.

**AC6:** Lint warns about an event whose Means cell is blank, and never about one that has a meaning or a contract with no Means column.

**AC7:** Contracts written before this change read and run exactly as they did.
