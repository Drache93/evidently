# Contract: plain-english@0

Every check put into plain words that someone who doesn't know the code (a PM) can read, generated from the check itself so the words can't drift from what it tests. Requirements: [../requirements.md](../requirements.md). This contract is evidently's own: evidently is built with evidently.

## What exists today

- **The check language** is parsed by `parse` in [lib/lang.js:194](../../../lib/lang.js), one node per line (`parseLine`, [lib/lang.js:139](../../../lib/lang.js)): `forall` (with `anchor`, optional `where`, a `body`), `expect`, `once`, `never` (optional `until`), `before` (`first`, `then`), `count` (`op`, `n`). A pattern is `{type, fields: [{key, value}], actor}`, a value `{kind: var | lit | any, negate}`. Six clause kinds and two scope kinds: small enough to put every one into words.
- **What a clause means** is in [docs/spec.md, Check language](../../../docs/spec.md#check-language). Two details the words must not get wrong: a `forall` body looks **only at events after** the anchor, and `P before Q` means **every Q has an earlier P** (not "P, then Q").
- **The Events table** is read by `parseEvents` in [lib/contract.js:28](../../../lib/contract.js): event names from the first cell's backticks, `(volatile)` fields from the others. It ignores the header row and any other column, so a Means column can be added without breaking a contract today.
- **Rules are parsed** in `parseContract` ([lib/contract.js:51](../../../lib/contract.js)); a check block becomes `r.ast` at [lib/contract.js:159](../../../lib/contract.js). Text outside a `### ID:` rule (like this contract's Examples) is ignored.
- **Where people read a rule today**: its title in the manifest's table ([lib/manifest.js:122](../../../lib/manifest.js)), the PR's evidence block ([lib/pr.js](../../../lib/pr.js)), `evidently lint` (titles only, `lintRows` in [bin.js:363](../../../bin.js)) and `evidently rules` (the full markdown of rule-set rules, [bin.js:412](../../../bin.js)). Nowhere shows what a check means without reading the check.
- **evidently has no trace events of its own yet.** `trace.js` is a no-op until a sink is attached, so adding `emit` calls to `lib/` costs nothing outside a scenario. A scenario run by `evidently run` loads the same `trace.js` the library does (`EVIDENTLY_LIB` is the repo root), so the library's events land in the scenario's trace.
- **Tests** are brittle files in `test/*.js`, run through `test/all.mjs`. Scenarios live in `test/evidently/`, outside that glob.

## Open questions

1. **Where on the command line?** A new `evidently explain <case> [--rule ID]` (and MCP `evidently_explain`), or the words under each rule in `evidently lint`, or in `evidently rules`. EN-05 assumes `evidently explain`.
2. **Where in the manifest and the PR block?** Under each title in the table (long cells), or a section after the table, "What each rule checks", one entry per rule. EN-05 assumes a section after the table, not folded, since a PM won't unfold it.
3. **Should lint suggest a Means column when there is none?** EN-10 assumes not: meanings are opt-in, and lint only warns about a blank cell in a Means column the contract has.
4. **The wording.** The Examples below are the spec for the words; they need a reader who isn't an engineer to say they read well. In particular: "Only after P: Q" for `P before Q`, "with the same id" for a variable bound earlier, and literal values written as "with waiting true".
5. **Later, not here:** failures in the same words (step 3 of the requirements), lint on rule titles (step 4), and grouping results by acceptance criterion.

## Actors

- `evidently`: the library and CLI under test, in the scenario's process.
- `sim`: the scenario: what it generated and asked for, the ground truth the library's events are checked against.

## Events

| Event | Emitted by | Data | Means |
| --- | --- | --- | --- |
| `rule.generated` | sim | `rule`, `checked` (true, false for a gap) | the scenario writes a rule |
| `meaning.generated` | sim | `type`, `meaning` (`given`, `blank`, `nocolumn`) | the scenario declares an event |
| `example.expected` | sim | `rule`, `words` | the scenario reads an example |
| `check.clause` | evidently | `parse`, `rule`, `line`, `kind` | evidently reads a clause |
| `check.pattern` | evidently | `parse`, `rule`, `line`, `slot`, `type` | evidently reads an event in a clause |
| `explain.clause` | evidently | `parse`, `rule`, `line`, `kind`, `text` | evidently puts a clause into words |
| `explain.pattern` | evidently | `parse`, `rule`, `line`, `slot`, `type`, `words` (`meaning`, `name`, `any`) | evidently puts an event into words |
| `explain.rule` | evidently | `parse`, `rule`, `words` | evidently puts a check into words |
| `explain.shown` | evidently | `rule`, `surface` (`manifest`, `pr`, `explain`) | a reader is shown a rule's words |
| `lint.warned` | evidently | `code`, `type` | lint warns |

`parse` counts the contracts parsed in the process (0, 1, 2…), so events from two parses of the same contract don't meet. `slot` says which pattern of a clause it is: `anchor`, `where`, `pattern`, `until`, `first` or `then`.

## Rules

### EN-01: Every clause of every check is put into words

- evidence: internals, determinism
- covers: AC2
- scenario: explain-random
- seeds: 50

```ruby check
forall check.clause {parse: $p, rule: $r, line: $l, kind: $k}:
  once explain.clause {parse: $p, rule: $r, line: $l, kind: $k}
```

### EN-02: Every event a check names is put into words

- evidence: internals, determinism
- covers: AC2
- scenario: explain-random
- seeds: 50

```ruby check
forall check.pattern {parse: $p, rule: $r, line: $l, slot: $s, type: $t}:
  once explain.pattern {parse: $p, rule: $r, line: $l, slot: $s, type: $t}
```

### EN-03: An event with a meaning is always described by its meaning

- evidence: internals, determinism
- covers: AC1, AC4
- scenario: explain-random
- seeds: 50

```ruby check
forall meaning.generated {type: $t, meaning: given}:
  expect explain.pattern {type: $t, words: meaning}
  never explain.pattern {type: $t, words: name}
```

### EN-04: An event with no meaning still reads, by its name

- evidence: internals, determinism
- covers: AC4
- scenario: explain-random
- seeds: 50

```ruby check
forall meaning.generated {type: $t, meaning: !given}:
  expect explain.pattern {type: $t, words: name}
  never explain.pattern {type: $t, words: meaning}
```

### EN-05: A rule's words are shown in the manifest, the PR's evidence block and on the command line

- evidence: internals, determinism
- covers: AC5
- assumes: open question 1, open question 2
- scenario: explain-random
- seeds: 50

```ruby check
forall rule.generated {rule: $r, checked: true}:
  expect explain.shown {rule: $r, surface: manifest}
  expect explain.shown {rule: $r, surface: pr}
  expect explain.shown {rule: $r, surface: explain}
```

### EN-06: A gap has no words, because nothing checks it

- evidence: internals, determinism
- covers: AC5
- scenario: explain-random
- seeds: 50

```ruby check
forall rule.generated {rule: $r, checked: false}:
  never explain.shown {rule: $r}
```

### EN-07: Each example check reads exactly as the contract's Examples say

- evidence: determinism
- covers: AC3
- scenario: examples
- seeds: 1

```ruby check
forall example.expected {rule: $r, words: $w}:
  once explain.rule {rule: $r, words: $w}
```

### EN-08: Lint warns about each event whose meaning is blank

- evidence: internals, determinism
- covers: AC6
- scenario: explain-random
- seeds: 50

```ruby check
forall meaning.generated {type: $t, meaning: blank}:
  once lint.warned {code: no-meaning, type: $t}
```

### EN-09: Lint never asks for a meaning the contract gave

- evidence: internals, determinism
- covers: AC6
- scenario: explain-random
- seeds: 50

```ruby check
forall meaning.generated {type: $t, meaning: given}:
  never lint.warned {code: no-meaning, type: $t}
```

### EN-10: Lint never asks for meanings from a contract with no Means column

- evidence: internals, determinism
- covers: AC6
- assumes: open question 3
- scenario: explain-random
- seeds: 50

```ruby check
forall meaning.generated {type: $t, meaning: nocolumn}:
  never lint.warned {code: no-meaning, type: $t}
```

### EN-11: Contracts written before this change read and run as they did

- evidence: determinism
- covers: AC7
- guard: every existing contract, none of which has a Means column
- check: cmd npm test

## Scenarios

| Scenario | Actors | Level | Real | Faked | The seed decides |
| --- | --- | --- | --- | --- | --- |
| `explain-random` | evidently, sim | logic | the contract parser, the words, the manifest, the PR block, `evidently explain` and lint, in one process | the run results the manifest and PR block are rendered from (made-up statuses, no scenario runs) | how many events and rules; per contract, whether it has a Means column; per event, a meaning or a blank cell; per rule, a check or a gap; each check's clauses (all six kinds, `forall` and `where`, nesting up to three deep), its fields (a variable bound earlier, a new one, a literal, a negation, `_`), its actors and `*` |
| `examples` | evidently, sim | logic, deterministic | the parser and the words, on the Examples below | nothing | nothing: one run (`seeds: 1`) |

Positive controls, so no `never` passes for free: `explain-random` names every event with a meaning in at least one check (EN-03), and every event without one (EN-04); across its seeds, some contracts have blank Means cells (EN-08 and EN-09's `lint.warned`) and some rules are gaps (EN-06).

## Examples

What each check below must read as: the spec for the words, for a reader who isn't an engineer to review (open question 4). The `examples` scenario reads this section, so changing a word here changes what EN-07 demands. Each example uses these meanings:

| Event | Means |
| --- | --- |
| `msg.sent` | the phone sends a message |
| `msg.applied` | the mac applies a message |
| `fault.drop` | the connection drops |
| `conn.error_handled` | the phone handles the connection's error |
| `conn.closed` | the phone closes the connection |
| `run.queued` | a run is queued |
| `device.offline` | a device goes offline |
| `device.online` | a device comes back online |
| `run.started` | a run starts |
| `sync.requested` | |

#### EX-01: one clause

```ruby check
once msg.applied
```

```text words
Exactly once: the mac applies a message.
```

#### EX-02: a scope, and a variable bound by it

```ruby check
forall msg.sent {id: $id}:
  once msg.applied {id: $id}
```

```text words
Each time the phone sends a message, from then on:
- Exactly once: the mac applies a message with the same id.
```

#### EX-03: before, and a nested scope with any event

```ruby check
forall fault.drop {conn: $c}:
  conn.error_handled {conn: $c} before conn.closed {conn: $c}
  once conn.closed {conn: $c}
  forall conn.closed {conn: $c}:
    never * {conn: $c}
```

```text words
Each time the connection drops, from then on:
- Only after the phone handles the connection's error with the same conn: the phone closes the connection with the same conn.
- Exactly once: the phone closes the connection with the same conn.
- Each time the phone closes the connection with the same conn, from then on:
  - Never: anything happens with the same conn.
```

#### EX-04: where, until, an actor, and a variable matched to another field

```ruby check
forall run.queued {run: $r, device: $d} where device.offline {device: $d}:
  never run.started {run: $r} until device.online {device: $d}
  once run.started {run: $r} on $d
```

```text words
Each time a run is queued, if a device goes offline with the same device before it, from then on:
- Never, until a device comes back online with the same device: a run starts with the same run.
- Exactly once: a run starts with the same run, on that device.
```

#### EX-05: counts, literals, negation, and an event with no meaning

```ruby check
count msg.applied {lane: mixed} <= 3
count sync.requested > 0
never msg.sent {lane: !mixed} on !phone
```

```text words
- At most 3 times: the mac applies a message with lane mixed.
- At least once: `sync.requested` happens.
- Never: the phone sends a message with lane not mixed, not on phone.
```

## Bugs

| Bug | From | Caught by |
| --- | --- | --- |
| before-backwards | ref before-backwards | EN-07 |
| meaning-without-fields | ref meaning-without-fields | EN-03, EN-07 |
| lint-asks-everyone | ref lint-asks-everyone | EN-10 |
| gap-said | ref gap-said | EN-06 |
| nested-dropped | ref nested-dropped | EN-01 |
