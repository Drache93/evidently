<p align="center">
  <img src="docs/logo.svg" alt="evidently" width="340">
</p>

<p align="center">
  <b>Executable contracts for your features.</b><br>
  Write a feature's rules before the code. Prove each one against seeded, replayable runs.<br>
  Keep the evidence, and prove them again on every change.
</p>

<p align="center">
  <i>“It is a capital mistake to theorize before one has data.”</i><br>
  <sub>Sherlock Holmes, <i>A Scandal in Bohemia</i></sub>
</p>

<p align="center">
  <img alt="license: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-d9a441">
  <img alt="node 20 or later" src="https://img.shields.io/badge/node-%3E%3D20-a8782a">
  <img alt="tests: brittle" src="https://img.shields.io/badge/tests-brittle-7a1f2e">
  <img alt="1 runtime dependency" src="https://img.shields.io/badge/runtime%20deps-1-d9a441">
  <img alt="MCP server included" src="https://img.shields.io/badge/MCP-server-a8782a">
  <img alt="Claude Code plugin" src="https://img.shields.io/badge/Claude%20Code-plugin-d9a441">
  <img alt="status: experimental" src="https://img.shields.io/badge/status-experimental-f0b429">
</p>

<p align="center">
  <img src="docs/demo-catch.svg" alt="A recorded terminal session: evidently lint on a contract, evidently run with every rule met, then evidently run --bug lag puts a known bug back in a scratch worktree and reports LINK-02 not met with the failing seed, check line and event, and the bug caught by LINK-02" width="900">
</p>

## Install

In Claude Code, the plugin installs the MCP server and two skills together: [`evidently`](skills/evidently/SKILL.md), the workflow from first run to the evidence, and [`evidently-contract`](skills/evidently-contract/SKILL.md), which writes a contract before any code. The server needs Node.js 20 or later, and nothing else:

```
/plugin install evidently --marketplace Drache93/evidently
```

(On older Claude Code: `/plugin marketplace add Drache93/evidently`, then `/plugin install evidently@evidently`.) For the `evidently` command line, see [Install and quick start](#install-and-quick-start).

## Why evidently

A change claims *"handles reconnects"*, *"applies each message once"*, *"fixed the race"*. Whether a person or a coding agent made it, those claims are theories until something checks them, and they're hard to check:

- 🫥 **Tests pass vacuously.** A check that nothing was applied twice passes just as well when nothing was sent at all.
- 🎲 **Distributed bugs are flaky.** A drop or a restart at the wrong moment fails one run in thirty, and nobody can make it fail again.
- 📝 **The requirements drift.** What was agreed lives in an issue; what was tested lives in the code; nothing joins them.

evidently joins them. The rules are written first, as a markdown **contract**. Each rule is checked against the **event traces** of seeded scenario runs, or by a command, or by path coverage. A rule nothing checks yet is a **gap**, reported as not met until its check is written. The result is a **manifest**, the evidence for every claim: which rules are met, which aren't (with the seed and the event that broke them), and which no run could prove. It goes wherever the claim is made: a PR, a release, a nightly CI job, a review.

Every Holmes needs a Watson, and evidently's is [bugbear](https://github.com/Drache93/bugbear): the chronicler that writes down what the program actually did at runtime. **evidently says what broke, bugbear shows why.**

> *"I am lost without my Boswell."*<br>
> <sub>Sherlock Holmes, of Watson, <i>A Scandal in Bohemia</i></sub>

## How it works

```mermaid
flowchart LR
  R["📋 requirements.md<br/>acceptance criteria"] --> C["📜 contract.md<br/>numbered rules + checks"]
  C --> L{{"evidently lint"}}
  C --> S["🎲 seeded scenarios<br/>drive the real code"]
  S -->|event traces| P{{"evidently run"}}
  C --> P
  P --> M["✅ manifest.md<br/>the evidence"]
  P -.->|a failing seed| D["🔁 evidently replay / step / events<br/>🐻 bugbear"]

  classDef evidently fill:#d9a441,stroke:#a8782a,color:#2a1a0c,font-weight:bold
  classDef file fill:#f6edda,stroke:#a8782a,color:#2a1a0c
  class L,P evidently
  class R,C,S,M,D file
```

1. **Contract first.** Requirements and rules are written and reviewed before any code, ideally by someone (or some agent) that won't write the code. `evidently lint` checks them on their own.
2. **Scenarios emit traces.** A scenario drives the real code and records events (`msg.sent`, `msg.applied`, `fault.drop`…) through `evidently/trace`, a tiny emitter with no dependencies. Every choice goes through a seeded RNG, so a seed is a run you can replay.
3. **`evidently run` checks every rule** on every seed, compares with the baseline, and writes the evidence to `.evidently/manifest.md`.

## A contract in 30 seconds

A rule from [examples/linking/contract.md](examples/linking/contract.md), a toy phone-to-mac link with the shape of two real linking bugs:

````markdown
### LINK-02: Every message is applied exactly once, even across a restart
- evidence: determinism
- scenario: sync
- seeds: 30

```ruby check
forall msg.sent {id: $id}:
  once msg.applied {id: $id}
```
````

- **The heading is the claim.** `LINK-02` is the ID the manifest, the reports and the review all use.
- **The fields say how it's proven:** by the `sync` scenario, over 30 seeds. `evidence:` names the kind of evidence (`determinism`, `internals` or `real-run`; `human` marks a rule with no check yet, a gap).
- **The check is a few lines over events:** for every `msg.sent`, bind `$id`, and require exactly one `msg.applied` with that id. If no `msg.sent` ever happens, the rule is *can't run*, not met: **a rule never passes vacuously.**

**Every check also reads in plain words**, for a reviewer who doesn't read checks: `evidently explain linking` prints, under LINK-02, *"Each time the phone sends a message, from then on: exactly once, the mac applies a message with the same id."* The words are generated from the check, from what each event means (a `Means` column in the contract's Events table), so they can't drift from what it tests; the manifest and the PR's evidence block show them too. A rule whose words don't say what its title claims has a check or a title to fix. See [docs/spec.md](docs/spec.md#plain-words).

The check language is deliberately small: `expect`, `once`, `never`, `never … until`, `before` and `count`, under `forall … where` scopes. Rules can instead be a command (`check: cmd`), path coverage (`check: paths`), or a chaos run (`check: chaos`). A rule written as `evidence: human` with no check is a **gap**: it counts as not met, and closes when its check is written. See [docs/spec.md](docs/spec.md#3-rules).

## Scenarios, traces and rules: why this proves more than a test

**A scenario is a test in your repo.** It imports your real code and your own test helpers: a local network, real storage, as many devices or processes as the feature needs. It fakes only what you choose to fake, such as an AI model or a payment provider. Two things make it different from an ordinary test:

1. **It records what happened, and asserts nothing.** Your code reports events through `evidently/trace`, a tiny no-op-by-default emitter, at the points that matter: a message sent, a message applied, a branch taken. The scenario also records what it observes at the boundaries, such as which device ran something.
2. **A seed drives every choice.** How many messages, when a connection drops, when a device restarts. Seed 7 is always the same run, so any failure can be replayed exactly.

The **contract** then judges the trace, using rules written and reviewed *before* the code. Nobody can make a rule pass by asserting less, because the scenario asserts nothing.

### What a trace looks like

Here is a real trace from [the linking example](examples/linking), with its `lag` bug put back (`evidently run linking --bug lag`): the mac saves what it has applied late, so after a restart it asks for messages it already applied. One event per line (NDJSON); the `at` timestamps are trimmed here:

```jsonc
{"v":1,"seq":0,"actor":"phone","lseq":0,"type":"conn.opened","data":{"conn":1,"peer":"mac"}}
{"v":1,"seq":1,"actor":"phone","lseq":1,"type":"msg.sent","data":{"id":"m0","conn":1}}
{"v":1,"seq":2,"actor":"phone","lseq":2,"type":"msg.sent","data":{"id":"m1","conn":1}}
{"v":1,"seq":3,"actor":"mac","lseq":0,"type":"msg.applied","data":{"id":"m0"},"cause":[["phone",1]]}
{"v":1,"seq":4,"actor":"sim","lseq":0,"type":"fault.restart","data":{"device":"mac"}}
{"v":1,"seq":5,"actor":"mac","lseq":1,"type":"sync.requested","data":{"have":0}}
{"v":1,"seq":6,"actor":"phone","lseq":3,"type":"msg.resent","data":{"id":"m0","conn":1},"cause":[["mac",1]]}
{"v":1,"seq":7,"actor":"mac","lseq":2,"type":"msg.applied","data":{"id":"m1"},"cause":[["phone",2]]}
{"v":1,"seq":8,"actor":"mac","lseq":3,"type":"msg.applied","data":{"id":"m0"},"cause":[["phone",3]]}
```

Each event names the **actor** it happened on, its order on that actor (`lseq`), and what **caused** it, so evidently can compare runs by causal order as well as by exact order.

The rule it breaks:

```ruby
forall msg.sent {id: $id}:
  once msg.applied {id: $id}
```

And what `evidently run` reports:

```text
✘ LINK-02  Every message is applied exactly once, even across a restart
           9 failing: sync seed 1: line 42 `once msg.applied {id: $id}`: 2 matching,
           expected == 1, msg.applied on mac (event 8)
```

Read the trace and the bug is plain: `m0` is applied at event 3, the mac restarts at 4, asks for everything (`have: 0`) at 5 because it never saved, the phone resends `m0` at 6, and the mac applies it again at 8. An ordinary test that sends a few messages and checks they arrived would pass, because they all did arrive. It takes a restart at the wrong moment, which the seed chose, and a rule about *every* message to see it.

### What that brings

- 🎲 **Many orderings, not one.** Each scenario runs over many seeds, and with `"chaos": true` again with faults injected. A rule must hold on every run.
- 🔁 **Every failure is replayable.** The manifest names the seed. `evidently replay` reruns it and confirms it reproduces; `evidently step` and `evidently events` show what led up to it.
- 🫥 **No vacuous passes.** "Never applied twice" proves nothing if nothing was sent. Like the dog that did nothing in the night-time, an event that never happened is a clue, not an all-clear: the rule comes back *can't run*, not met.
- 🧱 **Rules cross scenarios.** "Applied exactly once" is checked on every scenario's trace, including ones written for other rules.
- 📜 **The judgement is reviewable.** Rules live in the contract, so weakening one is a visible change to the contract, not an edited assertion in a test file.

### Levels: the same rules, more and more real

A feature usually has scenarios at more than one level, and the same contract judges them all:

| Level | What's real | What's faked | Good for |
| --- | --- | --- | --- |
| Logic | one component's code | its neighbours | fast, many seeds, every branch |
| Integration | several real components, a local network | external services | ordering, faults, convergence, under chaos |
| End to end | the real app, as a user drives it | nothing, or almost nothing | that it all fits, with screenshots as evidence |

**The honest limit:** evidence is only as good as the events. An event emitted by the code at the branch it describes is strong. An event a scenario records about what it observed is only as trustworthy as that scenario's code, which is why scenarios are reviewed code like everything else.

## What a rule can come back as

| In the manifest | In the terminal | Means |
| :-- | :-: | :-- |
| ✅ **met** | `✔` | Every clause held on every seed that ran |
| ❌ **not met** | `✘` | A seed broke it; the manifest names the seed, the clause and the first event that broke it |
| ⚠️ **unproven** | `?` | In a real run, the order of two events couldn't be established, so it's neither met nor not met |
| ⛔ **can't run** | `⊘` | The scenario is missing, or the run gave the rule nothing to check (no vacuous passes) |
| 🚧 **gap** | `○` | The rule has no check (`evidence: human`), so nothing proves it: counted as not met, and it fails `evidently ci`. Close it by writing a check: a check block over events, a `check: cmd`, or a check on screenshots or e2e evidence |
| ➖ **waived** | `–` | Waived in the contract, with a reason a reviewer can disagree with |

Here is the manifest from the run above, as GitHub renders it:

> ## Evidence
>
> Contract: toy-linking@0 · evidently 0.1.0 · trace v1 · strict order · 10 scenario runs · variant bug-lag
>
> | Rule | Status | Evidence |
> | --- | --- | --- |
> | LINK-01 A dropped connection is handled, closed once, and then left alone | ✅ met | 10 runs |
> | LINK-02 Every message is applied exactly once, even across a restart | ❌ not met | 9 failing: sync seed 1: line 42 `once msg.applied {id: $id}`: 2 matching, expected == 1, msg.applied on mac (event 8) |
> | LINK-03 A restarted mac asks once for what it hasn't saved | ✅ met | 10 runs |
>
> ✅ 2 met, ❌ 1 not met

**A gap is not a pass.** A rule only a person could judge is a gap in the contract, not a judgement call to tick: name what the judgement rests on (an event, a command's exit code, what a screenshot shows) and check that. The example's `LINK-03` began as "the link feels instant", `evidence: human`, and was closed as a check that a restarted mac asks once for what it hasn't saved.

A met rule is evidence from the runs evidently made, not a guarantee: it says the rule held on those seeds, in those scenarios. A run compared with its baseline also calls out, at the top, every rule that was met then and isn't now.

## Prove the rules have teeth: before, after and real bugs

A rule that passes proves little on its own: it might have passed before the change too, or pass whatever the code does. `evidently prove` runs the same contract against other versions of the code and says in advance which rules must fail. It's mutation testing with real, curated bugs.

| Version of the code | What it is | Expected |
| :-- | :-- | :-- |
| **after** | the code as it is | every rule met |
| **before** (`--base <ref>`) | the base ref's code, with the current contract and scenarios | the change's new rules **not** met; its guards (`- guard:`) met. A rule met before and after tests nothing the change adds, and is flagged |
| **bug** | the current code with one known bug put back | the rules that claim to catch it **not** met. A bug whose rules all stay met is *missed* |

The bugs are listed in the contract, with the rules that must catch them:

```markdown
## Bugs

| Bug | From | Caught by |
| --- | --- | --- |
| lost-ack | fix 3e1a9c0b72d4 | SYNC-02 |
| double-close | ref double-close | CONN-01, CONN-03 |
```

**Git history is the store, so main never carries a pile of patches.** `fix <sha>` is the reverse of the commit that fixed the bug, worked out each time it runs (leaving out the contract and scenarios); `evidently bug add <case> <name> --fix <sha> --caught-by ID` writes just the row. A bug that isn't one commit's reverse is a patch on the `evidently-bugs` branch (`ref <name>`), written by `evidently bug save` without ever checking the branch out. A bug whose patch no longer applies is *stale*, not caught or missed: refresh it with `evidently bug save`. In an open PR, the fix commit on its branch is fine; after a squash merge, `evidently lint` finds the commit it moved to on the base and says to update the row.

Every variant runs in a scratch `git worktree` under the OS temp folder: the current code (with uncommitted changes) or the base ref with the current contract laid over it, its own `node_modules` linking to your checkout's (workspace packages point into the worktree, so a scenario imports the variant's code), and the worktree removed afterwards. Your working tree and index are never touched, and a variant's manifest and traces go under `.evidently/variants/<name>/`, apart from the baseline.

<img src="docs/demo-prove.svg" alt="A recorded terminal session: git log shows the fix commit and the commit before it; the contract's Bugs table lists lag and no-error-listener; evidently prove linking --base HEAD~1 shows every rule met after, LINK-01 as a guard met before and after, LINK-02 not met before the change, and each bug caught by the rule that claims it" width="900">

`evidently prove` writes one manifest with a section for each:

> ### Before the change (HEAD~1)
>
> | Rule | Before | After | Verdict |
> | --- | --- | --- | --- |
> | LINK-01 A dropped connection is handled, closed once, and then left alone | ✅ met | ✅ met | ✅ guard: met before and after |
> | LINK-02 Every message is applied exactly once, even across a restart | ❌ not met | ✅ met | ✅ new: not met before the change |
> | LINK-04 (mixed) The last version and this one apply the same messages | ✅ met | on lane mixed | ✅ guard: met before the change |
>
> ### Bugs it catches
>
> | Bug | From | Result |
> | --- | --- | --- |
> | lag | bugs/lag.patch | ✅ caught by LINK-02 |
> | no-error-listener | bugs/no-error-listener.patch | ✅ caught by LINK-01 |
> | renamed-ids | bugs/renamed-ids.patch | ✅ caught by LINK-04 on mixed |

Each rule is judged on its own lanes, in before and bugs alike: `renamed-ids` changes the message id format, which no rule on the code as it is can see, so it's put back and run on the `mixed` lane, where the last release's link (`EVIDENTLY_BUILD_OLD`, as configured) meets the bugged one (`EVIDENTLY_BUILD_HEAD`), and `LINK-04` catches it. A lane that can't run here (no old build, exit 77) makes the bug *can't run*, with the reason, never missed.

It exits 1 when a rule isn't met after, a guard isn't met before, or a bug is missed; with `--strict`, also for a rule met before the change and for a stale, unavailable or can't-run bug. `evidently run <case> --bug <name>` (or `--bugs`, or `--at <ref>`) runs one variant on its own, and `evidently replay … --bug <name>` replays a seed in it.

## CI: one command

Proving a change takes more than one run: the contract linted, every rule met, the rules shown to fail before the change and with each known bug, and, for a repo whose state outlives a version, the last release and this one run together. `evidently ci` runs all of it in a fixed order, stops at the first stage that fails, and writes one report.

```mermaid
flowchart LR
  L{{"lint"}} --> A["after<br/>the code as it is"]
  A --> B["before<br/>the base's code"]
  B --> G["bugs<br/>each put back"]
  G --> M["other lanes<br/>e.g. mixed versions"]
  M --> E["e2e lanes<br/>sandboxed, screenshots"]
  E --> R["📋 .evidently/ci/report.md<br/>+ GitHub step summary"]

  classDef evidently fill:#d9a441,stroke:#a8782a,color:#2a1a0c,font-weight:bold
  classDef file fill:#f6edda,stroke:#a8782a,color:#2a1a0c
  class L evidently
  class A,B,G,M,E,R file
```

It's one model: **rules × lanes × builds.** A **build** is a named version of the repo (`merge-base:origin/main`, `latest-tag:v*`, any ref), checked out in a scratch worktree with an optional build command. A **lane** says how scenarios run: which builds they get (`EVIDENTLY_BUILD_OLD`), which services start first (a local testnet, ready when it prints a JSON line), whether they run in a sandbox (bubblewrap: read-only filesystem, fresh `HOME`, no network, or a dummy interface so apps think they're online while nothing leaves), and whether they take screenshots. A **rule** names its lane with `- lane: mixed` and is judged only on that lane's traces. All of it lives in `evidently/evidently.json`:

```jsonc
{
  "builds":   { "release": { "ref": "latest-tag:v*" } },
  "services": { "dht": { "run": "node evidently/services/dht.mjs", "env": "DHT_BOOTSTRAP" } },
  "lanes": {
    "mixed": { "builds": { "OLD": "release" }, "scenarios": "mixed-*" },
    "e2e":   { "command": "npx playwright test e2e/{scenario}.spec.ts", "services": ["dht"],
               "sandbox": { "network": "dummy" }, "shots": true }
  },
  "ci": {
    "pr":      { "lanes": ["lint", "after", "before", "bugs", "mixed"], "base": "origin/main" },
    "nightly": { "lanes": ["after", "mixed", "e2e"], "seeds": 50, "fresh": true }
  }
}
```

A lane that can't run here (no tag to build, no bubblewrap, a scenario that exits 77) says so as *can't run*, with the reason, and doesn't fail the run. A **gap** does: a rule with no check fails the stage of its lane (after, by default), and the verdict counts gaps apart from failures (`✘ red: 1 problem, 2 gaps at after`). Scenarios and `check: cmd` rules get `EVIDENTLY_BASE`, the ref the run compares against (`--base`, the profile's `base`, else `origin/HEAD`), so a repo rule like `git log ${EVIDENTLY_BASE:-origin/main}..HEAD` judges a stacked PR against the branch below it. A nightly run with fresh random seeds pins any seed that fails in `pinned-seeds.json`, and every run after runs it too. Exit codes: 0 green, 1 a rule not met or a gap, regressed, a guard broken or a bug missed, 2 a usage or config error.

<img src="docs/demo-ci.svg" alt="A recorded terminal session: the example's evidently.json with a build, a mixed lane and a pr profile; evidently ci runs lint, after, before, bugs and mixed, each stage green, and writes .evidently/ci/report.md; then the lag bug is put back and evidently ci stops at after with LINK-02 not met, skipping the rest" width="900">

In GitHub Actions:

```yaml
- uses: actions/checkout@v4
  with: { fetch-depth: 0 }                  # before, bugs and builds need history and tags
- uses: Drache93/evidently@v0               # on pull_request: --base is the branch it targets
- uses: Drache93/evidently@v0               # on schedule
  with: { profile: nightly, e2e: true }
```

The action runs `evidently ci` by default; `command`, `base`, `profile`, `e2e` and `args` change what it runs, and `pr: true` also puts the [evidence block](#-evidence-in-a-pull-request) at the top of the pull request.

The report lands in the job summary (`$GITHUB_STEP_SUMMARY`).

### 🧾 Evidence in a pull request

When the change is a PR, `evidently pr` puts evidently's own output at the top of it: the ci stages, every rule after the change, before it, and each known bug put back, exactly as the terminal shows it. With `--evidence <branch>` the screenshots go on a branch of their own, so the PR shows them inline, each once, captioned with the rules it shows: pictures of the rules this change made pass first, pictures of rules already met folded, and pictures no rule names listed apart (`--image` also draws the output as a terminal image). Under it, folded: why each new rule failed before the change, with the trace events from that run, and the evidence each passing check judged. It refuses a report for another commit, and the same report always gives the same block, so CI can keep it current on every push:

```sh
evidently pr --from .evidently/ci/report.json --evidence evidently-evidence --update <owner>/<repo>#<n> --yes
```

It replaces only what's between its markers in the PR body (at the top when there are none). Without `--yes` it prints the diff and pushes nothing.

The full workflow, the sandbox and every field are in [docs/spec.md](docs/spec.md#3d-lanes-builds-and-ci).

## Tour

Every frame below is recorded from the real CLI by [scripts/demo.js](scripts/demo.js), run against [examples/linking](examples/linking).

### 🔁 Debug a failure: replay, query, step

The failing seed reproduces: `evidently replay` runs it again and counts the distinct traces. `evidently events` and `evidently step` walk the trace to the event that broke the rule.

<img src="docs/demo-debug.svg" alt="A recorded terminal session: evidently run --bug lag --rule LINK-02 fails on sync seed 1 at event 8; evidently replay linking sync 1 --bug lag --times 5 gives one distinct hash; evidently events --grep m0 shows m0 applied at events 3 and 8; evidently step shows the restart and resend around event 8" width="900">

### 📜 Rules and checks: a rule, a trace, no vacuous passes

`evidently check` runs rules against traces you already have: a saved seed, a CI run, a real device. Take the event a rule is about out of a trace and the rule says it has no evidence, rather than passing.

<img src="docs/demo-contract.svg" alt="A recorded terminal session: the LINK-02 rule printed from the contract, evidently check against a failing trace reports it not met, and evidently check against a trace with every msg.sent removed reports LINK-02 can't run" width="900">

### ✅ The evidence: cases and the manifest

`evidently cases` lists every case and its last result; `.evidently/manifest.md` is the evidence to share, in a PR or anywhere else. Add `.evidently/` to the repo's `.gitignore`: `evidently lint` warns until it's there.

<img src="docs/demo-manifest.svg" alt="A recorded terminal session: evidently cases shows the linking case and its last run, then the manifest markdown with a status emoji per rule, the rules before the change, and the bugs they catch" width="900">

### 🧭 Every command

<img src="docs/demo-help.svg" alt="A recorded terminal session: evidently --help listing every command, then evidently run --help listing its flags" width="900">

## For coding agents

evidently is built to be driven by an agent. The [plugin](#install) installs the MCP server and both skills together. Or add the server by hand, from a clone:

```sh
claude mcp add evidently -- node /path/to/evidently/bin-mcp.js
```

| Tool | Does |
| :-- | :-- |
| `evidently_explain` | Every rule with what its check checks, in plain words generated from the check: for a reviewer who doesn't read checks |
| `evidently_lint` | Check a contract before any code: syntax, scenarios, acceptance criteria no rule covers, unused events, gaps (errors with `strict`) |
| `evidently_run` | Run the scenarios, check every rule, write the manifest, return each failure with its seed and each gap; with `at` or `bug`, as a variant |
| `evidently_ci` | The green that counts: lint, after, before, bugs and every lane of a ci profile, one report, screenshot paths |
| `evidently_prove` | After, before and every known bug: show the rules catch what they claim |
| `evidently_pr` | The PR's evidence block as markdown, from the ci report for this commit, for the user to put in the PR |
| `evidently_bug_add` · `evidently_bug_save` | Add a bug to the contract: a fix commit, or a patch on the `evidently-bugs` branch |
| `evidently_check` | Check rules against traces you already have |
| `evidently_replay` | Re-run one seed; with `times`, count the distinct traces |
| `evidently_events` · `evidently_step` · `evidently_diff` | Query a trace, see the events around a step, find where two traces part |
| `evidently_cases` | List the cases and their last results |

The server's instructions tell the agent when to reach for evidently and what it must never do; the [`evidently` skill](skills/evidently/SKILL.md) has the whole workflow:

1. **Contract first.** The [`evidently-contract` skill](skills/evidently-contract/SKILL.md) takes a feature or issue to `requirements.md` and a reviewed `contract.md`, linted, before any code. The plugin includes it; without the plugin, link both skills: `ln -s /path/to/evidently/skills/evidently /path/to/evidently/skills/evidently-contract ~/.claude/skills/`.
2. **Then code.** `evidently_run` before writing code, to save a baseline (for a new feature most rules start not met or can't run), then work until it's green. *Can't run* is not a pass, and neither is a gap: a rule the agent can't check yet is reported, with the check it proposes, never marked human and left. When a rule fails, `evidently_replay` its seed, `evidently_step` to the failing event, and find out why with bugbear, its Watson. Fix the code, not the check: a wrong rule is a contract change for a human to review.
3. **Then evidence.** When the agent fixes a bug a rule should have caught, it adds it under `## Bugs` (`evidently_bug_add`). Before calling the change done, `evidently_ci` against the branch it targets: every rule met on every lane, new rules not met before the change, every bug caught. Paste the report, look at its screenshots, and explain every rule that was met before and isn't now. Then `evidently_pr` renders the PR's evidence block for the user to put in the PR.

## Rule sets, and features across repos

**Rule sets** are rules shared across features: a markdown file in the repo, or in a rules repo **pinned by commit** (a branch or tag is refused, so a set can't change under a contract without a PR). A repo lists them in `evidently/evidently.json`:

```json
{
  "rulesets": [
    { "from": "rules.md" },
    { "from": "https://example.com/team/evidently-rules.git", "ref": "<40-hex sha>", "path": "p2p.md", "as": "answer" }
  ]
}
```

A set's `path` may be a folder of `.md` files, read as one set, and a git set is fetched as a partial clone: only the files the set names are downloaded, never the rest of the rules repo. An `inherit` set's rules (the default) join every part. An `answer` set's rules must each be answered by the part's own rule with the same ID, or waived under `## Waivers` with a reason.

**Features across repos.** A feature that touches an app and its core library is split into **parts**, one per repo, under the same `evidently/<feature>/` folder name. Each part proves only what its repo owns; `relies on: core/CORE-04` links across the boundary, and `evidently lint <feature>` checks coverage of the acceptance criteria across every part. From one repo, name the other with `--with`: `evidently run <feature> --with ../core-repo` checks every part and writes one manifest. See [docs/spec.md](docs/spec.md#3b-where-contracts-live-and-features-with-parts).

## Install and quick start

evidently needs Node.js 20 or later. Its one runtime dependency is the command line parser, [paparam](https://github.com/holepunchto/paparam).

```sh
git clone https://github.com/Drache93/evidently && cd evidently && npm install
ln -s "$PWD/bin.js" ~/.local/bin/evidently

evidently run examples/linking                   # the toy: all met, saved as the baseline
evidently run examples/linking --bug lag         # put a known bug back: LINK-02 not met, with seed, clause and event
evidently prove examples/linking                 # every rule met, and every bug in ## Bugs caught
evidently replay examples/linking sync 1 --bug lag --times 5
```

In your own repo:

```sh
evidently cases                                  # every case and its last result
evidently lint my-feature                        # check a feature before code: AC coverage, rule sets, links, events
evidently explain my-feature                     # every rule's check in plain words, for review
evidently run my-feature                         # run every part's scenarios, one manifest
evidently run my-feature/core --rule CORE-02     # one part, one rule
evidently prove my-feature --base origin/main    # after, before and every known bug
evidently run my-feature --lane mixed            # the rules on one lane, with its builds, services and sandbox
evidently ci --base origin/main                  # before calling a change done: every stage, one report
evidently bug add my-feature/core lost-ack --fix 3e1a9c0 --caught-by CORE-02
evidently run my-feature --json                  # machine-readable, never coloured
evidently --help                                 # every command; evidently <command> --help for its flags
```

A case is a folder with `contract.md`, or just its name, found in `./evidently` and `./cases`, in every `--with` repo, and in `$EVIDENTLY_CASES` (colon-separated, for CI). `-C <dir>` runs any command as if started in `<dir>`, like `git -C`. Terminal output is coloured; `NO_COLOR` turns it off and `FORCE_COLOR=1` forces it on.

Scenarios emit events with `evidently/trace` (no dependencies, no I/O, works on Bare and Node):

```js
const trace = require('evidently/trace')
trace.attach((line) => sink.write(line + '\n'))
const ref = trace.actor('phone').emit('msg.sent', { id })
trace.actor('mac').emit('msg.applied', { id }, { cause: ref })
```

Developing evidently itself: `npm test` runs the tests under [brittle](https://github.com/holepunchto/brittle), through `test/all.mjs` (after adding a file under `test/`, regenerate it with `npm run test:generate`), and `node scripts/demo.js` re-records the demos above from the real CLI (`node scripts/demo.js debug` for one).

## Docs

- [docs/spec.md](docs/spec.md): the trace format, the check language, rule sets, results, bugs and variants, lanes, builds and `evidently ci`, the CLI and MCP
- [examples/linking](examples/linking): the toy contract and scenario used in every demo; `evidently run linking --bug lag` (or `--bug no-error-listener`) puts a bug back
- [skills/evidently](skills/evidently/SKILL.md): the skill for working on code with a contract: runs, failures, scenarios in any language, ci and the evidence
- [skills/evidently-contract](skills/evidently-contract/SKILL.md): the skill that writes requirements and a contract before code
- [examples/linking-go](examples/linking-go): the same toy with its scenario and trace written in Go, to show a scenario needs nothing from evidently

## Status and disclaimer

evidently is experimental: its commands, contract syntax and trace format may change without notice. It is a personal project, not affiliated with or endorsed by any employer or company.

evidently runs the scenario and check commands your contracts and configs name, with your permissions, so only point it at repos you trust. It reads the traces and repos you give it, and fetches a rule set from a git URL only when that rule set is pinned to a commit hash; `EVIDENTLY_OFFLINE=1` stops it fetching at all. It sends nothing anywhere else.

A met rule is evidence that the rule held in the runs evidently made, not a guarantee that the code is correct. Review what the rules say, and what they don't.

> *"There is nothing more deceptive than an obvious fact."*<br>
> <sub>Sherlock Holmes, <i>The Boscombe Valley Mystery</i></sub>

## License

Apache-2.0
