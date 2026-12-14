---
name: evidently
description: Work on code that has an evidently contract, from the first run to the evidence. Use when a task names an evidently case or feature, when changing code a contract under evidently/ covers, when an evidently rule is not met, can't run or is a gap, when asked whether a change or PR is done or proven, to replay or debug a failing seed, to write or fix the scenarios that drive the code and emit trace events (in Node, Bare, Go or any other language), to add a fixed bug to a contract's Bugs table, or to run evidently ci and render the PR's evidence block. Writing a new contract is the evidently-contract skill.
---

# evidently: prove the rules, then ship the evidence

evidently checks a feature against its contract: numbered rules, each with a check over the event traces of seeded scenario runs. It says **what** broke (the rule, the scenario, the seed, the event); bugbear says **why**. The contract is the reviewed design: you change the code until the rules hold, never the rules until the code passes.

Contracts live in the repo they prove, under `evidently/<feature>/<part>/contract.md`, beside `evidently.json` (how to start a scenario) and `requirements.md`. `evidently_cases` lists them with their last results. No contract yet? Write one first with the **evidently-contract** skill.

## What a run says

| Status | Means | What to do |
| --- | --- | --- |
| ✔ met | every clause held on every seed | nothing; a new rule that was met *before* the change too tests nothing it adds |
| ✘ not met | a seed broke it: the seed, the check line, the first event | find out why (below), fix the code |
| ⊘ can't run | no run produced the events the rule needs: a scenario isn't written, an event is never emitted, or the scenario exited 77 (a tool or build missing here) | not a pass: write the scenario or emit the event; for 77, read its reason |
| ○ gap | a rule with no check (`evidence: human`) | not met, and `evidently_ci` fails on it: propose its check |
| ? unproven | in a real-device trace, the order two events came in couldn't be shown | add `cause` links, or say so |

Never present can't run, a gap or unproven as done.

## The loop

1. **Baseline before code.** `evidently_run` on the case. The first full run is saved as the baseline. For a new feature most rules start not met or can't run: that's expected. Read the reason for each one.
2. **Work until the same `evidently_run` is green.** Rerun one rule across all its seeds with `rules`, not just the seed that failed. A run that's slower than its lane's `slow` budget is named: usually a wait running out its window, so fix the wait.
3. **Close gaps by writing checks**, not by marking rules human: a check block over trace events, a `check: cmd` (a test suite, a lint), or a check over screenshots or e2e evidence. Propose the check for a human to review. A rule you can't check yet is a gap to report, with what its check would need.
4. **When a rule fails**, see [Finding out why](#finding-out-why). Fix the code, not the check. If the rule itself is wrong, say so and propose a contract change for a human to review; never edit a check block to make it pass.
5. **Keep the bugs you fix.** A bug a rule should have caught goes in the contract's `## Bugs` table with `evidently_bug_add`: `fix` is the commit that fixed it (on your branch while the PR is open; after a squash merge lint says where it moved, and you update the row), `caught_by` the rules that must catch it. A bug that isn't one commit's reverse goes to the `evidently-bugs` branch with `evidently_bug_save`; never commit patch files to main. If no rule catches it, that's a missing rule: propose one.
6. **Before calling the PR done: `evidently_ci`.** It is the green that counts: lint, the after lane, before the change (`base`: the branch the PR targets, e.g. `origin/main`), every bug under `## Bugs` put back, and every other lane the repo's ci profile names (mixed versions, e2e), stopping at the first stage that fails. Every rule must be met after the change, the change's new rules must not be met before it, guards (`- guard:`) must be, and every bug must be caught. Paste its `report.md`, look at every screenshot it lists, and explain every warning: a rule met before the change too, a stale bug, a lane that can't run here and why. `evidently_prove` is the same check for one case without the other lanes.
7. **The PR's evidence block:** `evidently_pr` renders it from that report. Show it to the user; they decide whether it goes in the PR. Don't write PR text about evidently by hand.

## Finding out why

1. **Reproduce.** `evidently_replay` the failing seed with `times: 5`. One distinct trace means the seed is the whole run. More than one means something escapes the seed (a real clock, an unseeded random, a race): that is the first finding.
2. **Find the event.** `evidently_step` to the event the check judged, and `evidently_events` (with `grep`) for what led up to it. The trace shows what the code reported, not why. `evidently_diff` finds where a passing and a failing trace part.
3. **Ask bugbear.** Put `__bugbear(...)` probes on both sides of the step before that event, then run the same seed under it: `bugbear_run` with `evidently replay <case> <scenario> <seed>`. Scenarios inherit the environment, so the probes log to the same run. Probe, rerun and probe again on exactly the same run. In a sandboxed lane, replay without `lane`, or add the log's folder to the lane's `writable`.
4. **Fix, rerun every seed of the rule, then keep the bug** (loop step 5).

## Variants and lanes

- `evidently_run` with `bug: <name>` puts one bug from `## Bugs` back; with `at: <ref>` it runs old code against the current contract. Both run in a scratch git worktree and never touch your working tree.
- Rules name the lane they're judged on (`- lane: mixed`); `evidently_run` with `lane` runs one. A failure there names its scenario `<scenario>@<lane>`: replay it by that name.
- Scenarios and `check: cmd` rules get `EVIDENTLY_BASE`, the ref the run compares against: a repo rule writes `git log ${EVIDENTLY_BASE:-origin/main}..HEAD`, so a stacked PR is judged against the branch below it.
- Before answering or waiving a rule from a rule set, read it in full with `evidently_rules`: lint shows titles only. A waiver is a reason a reviewer can disagree with, not a reading of a title.
- A trace from a real device run: `evidently_check` with `mode: "causal"`. Events on different devices are ordered only by `cause` links, and order that can't be shown is reported as unproven, never guessed.

## Writing scenarios

A scenario drives the real code and records what happened. It **asserts nothing**: the contract judges the trace, so nobody makes a rule pass by asserting less. It lives beside the code it drives (e.g. `test/evidently/`), using that repo's own test helpers; the case's `evidently.json` points at it:

```json
{ "command": "node {scenarios}/{scenario}.js", "scenarios": "../../../test/evidently", "cwd": "../../.." }
```

evidently starts the command once per seed with `EVIDENTLY_SCENARIO`, `EVIDENTLY_SEED`, `EVIDENTLY_TRACE` (the file to write) and, when known, `EVIDENTLY_BASE`; also `EVIDENTLY_CHAOS=1` on chaos runs and `EVIDENTLY_LANE` on a config lane.

- **Every choice goes through one RNG seeded from `EVIDENTLY_SEED`**: when a connection drops, which device sends first, how many messages. One seed is one replayable run. A real clock or unseeded random in a choice breaks replay.
- **Events come from the code, at the branch they describe** (`msg.applied` where it's applied), named `area.verb` in the past tense and declared in the contract's events table. An event a scenario records about what it saw is only as good as the scenario. Faults the scenario injects are `fault.*` events from the `sim` actor. Pass `cause` refs across actors so real-run order can be shown.
- **Exit 0** when the run finished; a non-zero exit fails every rule that uses it, with the last error line. **Exit 77** with the reason on the last line when something it needs isn't here (`EVIDENTLY_BUILD_OLD is not set`, `go is not installed`): can't run, not failed.
- **Never wait forever.** A run whose trace stops growing for 30 s is stopped as stuck. A wait on a peer that may never come gets its own deadline and ends in an event (`api.refused`).

By runtime:

- **Node:** `require(process.env.EVIDENTLY_LIB + '/scenario')()` gives `rng` (`int`, `bool`, `pick`, `shuffle`), `trace`, `fault(kind, data)` and `close()`. The code under test emits with `require('evidently/trace').actor('mac').emit(type, data, { cause })`, a no-op when no sink is attached.
- **Bare:** attach a sink yourself with `trace.attach(line => …)`.
- **Anything else** (Go, Rust, Python, Bun, Deno) needs nothing from evidently: append one JSON object per line to `EVIDENTLY_TRACE`, `{"v":1,"seq":n,"actor":"mac","lseq":n,"type":"msg.applied","data":{…},"cause":[["phone",2]],"at":ms}`, with `lseq` counting 0, 1, 2… per actor and `seq` over the file, under a lock if several threads emit. [examples/linking-go](https://github.com/Drache93/evidently/tree/main/examples/linking-go) is a complete one: a 100-line trace package, a scenario seeded from `EVIDENTLY_SEED`, and a `run.sh` that exits 77 without Go. Build once rather than per seed when compiling is slow.

## Command line

Every tool has a command, for a terminal or CI: `evidently run <case>`, `evidently ci --base origin/main`, `evidently replay <case> <scenario> <seed> --times 5`, `evidently step`, `evidently events --grep`, `evidently bug add`, `evidently pr`. `evidently <command> --help` lists the flags; the project's `docs/spec.md` is the full reference.
