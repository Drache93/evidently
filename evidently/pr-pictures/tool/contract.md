# Contract: pr-pictures@0

The PR's evidence block shows each picture once, under the rules it shows, with the rules this change made pass first, and draws evidently's output as an image only when asked. Requirements: [../requirements.md](../requirements.md).

## What exists today

- **`pr()`** ([lib/pr.js](../../../lib/pr.js), `async function pr`) builds the block. With `--evidence <branch>` it always draws the output as `evidently.svg` (`termsvg.card`) and pushes it with the screenshots; `render()` then folds it in under "evidently's output, as an image". The same output is already at the top of the block as text (`diffBlock`), so the image repeats it.
- **`render()`** ([lib/pr.js](../../../lib/pr.js)) shows recordings, then screenshots in a two-column table, each captioned `<scenario>@<lane> seed <n>: <step>`: where a picture came from, not which rule it shows. The rules a picture shows are only in the text above ("shows offline-send-picked-offline, …"), so a reader matches names by hand.
- **Which rules name which pictures**: each rule's `shots:` field, carried into its results (`r.shots`, [lib/check.js](../../../lib/check.js)); a rule with `shots: none: <why>` has `r.noShots`.
- **Which rules this change made pass**: the ci report's `before` stage gives each rule's verdict before the change (`new`: not met before, met now; `guard`: met before and after); after-stage results give the status now.
- **The action** ([action.yml](../../../action.yml)) runs `evidently pr --evidence <branch>` with `pr: true`.

## Open questions

1. **The flag's name.** `evidently pr --image` (and the action's `image: true`). PE-02 assumes it.
2. **A picture of a new rule and a rule already met**: shown first (it shows a new rule), with both rules in its caption. PE-05 assumes so: a picture leads when any rule it shows is new or failing.

## Actors

- `evidently`: the PR block's code, in the scenario's process.
- `sim`: the scenario, and what it made up: the rules, their verdicts, the pictures.

## Events

| Event | Emitted by | Data | Means |
| --- | --- | --- | --- |
| `pr.requested` | sim | `image` (true, false) | the scenario asks for the PR block |
| `rule.generated` | sim | `rule`, `group` (`new`, `failing`, `kept`), `noshots` | the scenario makes a rule |
| `shot.generated` | sim | `shot`, `group` (`lead`, `also`, `untied`) | the scenario takes a picture |
| `shot.named` | sim | `shot`, `rule` | a rule names a picture |
| `pr.image` | evidently | | the block shows evidently's output as an image |
| `evidence.file` | evidently | `path` | evidently puts a file on the evidence branch |
| `pr.picture` | evidently | `shot`, `section` (`lead`, `also`, `untied`), `embedded` | the block places a picture |
| `pr.caption` | evidently | `shot`, `rule` | a picture's caption names a rule |
| `pr.noshots` | evidently | `rule` | the block says why a rule has no picture |

A picture's `group` is what the scenario expects: `lead` when a rule that names it is new or failing, `also` when every rule that names it was met before the change, `untied` when no rule names it.

## Rules

### PE-01: evidently's output isn't drawn as an image unless asked

- evidence: internals, determinism
- covers: AC1
- scenario: pr-pictures
- seeds: 30

```ruby check
forall pr.requested {image: false}:
  never pr.image
  never evidence.file {path: evidently.svg}
```

### PE-02: Asked for, the image is drawn, pushed and shown

- evidence: internals, determinism
- covers: AC2
- assumes: open question 1
- scenario: pr-pictures
- seeds: 30

```ruby check
forall pr.requested {image: true}:
  once pr.image
  once evidence.file {path: evidently.svg}
```

### PE-03: Every picture the run took is in the block exactly once

- evidence: internals, determinism
- covers: AC3
- scenario: pr-pictures
- seeds: 30

```ruby check
forall shot.generated {shot: $s}:
  once pr.picture {shot: $s}
```

### PE-04: A picture's caption names every rule that shows it

- evidence: internals, determinism
- covers: AC4
- scenario: pr-pictures
- seeds: 30

```ruby check
forall shot.named {shot: $s, rule: $r}:
  once pr.caption {shot: $s, rule: $r}
```

### PE-05: A picture of a rule this change made pass, or of a failing rule, comes first, shown inline

- evidence: internals, determinism
- covers: AC5
- assumes: open question 2
- scenario: pr-pictures
- seeds: 30

```ruby check
forall shot.generated {shot: $s, group: lead}:
  once pr.picture {shot: $s, section: lead, embedded: true}
```

### PE-06: A picture only of rules met before the change is folded under "Also shown"

- evidence: internals, determinism
- covers: AC5
- scenario: pr-pictures
- seeds: 30

```ruby check
forall shot.generated {shot: $s, group: also}:
  once pr.picture {shot: $s, section: also}
```

### PE-07: A picture no rule names is listed, not shown

- evidence: internals, determinism
- covers: AC5
- scenario: pr-pictures
- seeds: 30

```ruby check
forall shot.generated {shot: $s, group: untied}:
  once pr.picture {shot: $s, section: untied, embedded: false}
```

### PE-08: A new or failing rule with no picture says why

- evidence: internals, determinism
- covers: AC6
- scenario: pr-pictures
- seeds: 30

```ruby check
forall rule.generated {rule: $r, group: !kept, noshots: true}:
  once pr.noshots {rule: $r}
```

### PE-09: The rest of the PR block works as it did

- evidence: determinism
- covers: AC1
- guard: the text block, freshness, --update and the trace excerpts
- check: cmd npm test

## Scenarios

| Scenario | Actors | Level | Real | Faked | The seed decides |
| --- | --- | --- | --- | --- | --- |
| `pr-pictures` | evidently, sim | integration | `pr()` and `render()`, a git repo in a temp folder, the evidence branch written with git plumbing (never pushed) | the ci report: rules, their verdicts before and after, and the pictures, made up rather than run | whether the image is asked for; how many rules, each new, failing or met before (kept), each naming pictures or `shots: none`; how many pictures, each named by no rule, one or several, recordings among them |

Positive controls: across its seeds, the image is asked for and not (PE-01, PE-02), and there are pictures in each group, and new rules with no picture (PE-08).

## Bugs

| Bug | From | Caught by |
| --- | --- | --- |
| card-always | ref card-always | PE-01 |
| first-rule-only | ref first-rule-only | PE-04 |
| kept-leads | ref kept-leads | PE-06 |
| untied-dropped | ref untied-dropped | PE-03, PE-07 |
| blind-silent | ref blind-silent | PE-08 |
