# Contract: toy-linking-go@0

The toy phone-to-mac link from [../linking](../linking/contract.md), written in Go ([link/link.go](link/link.go)), to show that evidently needs nothing from a scenario's language. The Go side has two parts:

- [trace/trace.go](trace/trace.go): about 60 lines that append trace v1 events to the file in `EVIDENTLY_TRACE`, and do nothing outside an evidently run.
- [scenarios/sync/main.go](scenarios/sync/main.go): a seeded run, with every choice drawn from one `math/rand/v2` generator that `EVIDENTLY_SEED` seeds.

[run.sh](run.sh) starts a scenario with `go run`. It exits 77 ("can't run here") when Go isn't installed. `evidently run linking-go --bug lag` puts a bug back, and `evidently prove linking-go` checks that the bug is caught.

## Events

| Event | Emitted by | Data |
| --- | --- | --- |
| `conn.opened` | phone | `conn`, `peer` |
| `conn.error_handled` | phone | `conn` |
| `conn.closed` | phone | `conn` |
| `msg.sent` / `msg.resent` | phone | `id`, `conn` |
| `msg.applied` | mac | `id` |
| `sync.requested` | mac | `have` |
| `fault.drop` | sim | `conn` |
| `fault.restart` | sim | `device` |

## Rules

### LINKGO-01: A dropped connection is handled, closed once, and then left alone
- evidence: internals, determinism
- scenario: sync
- seeds: 30

```ruby check
forall fault.drop {conn: $c}:
  conn.error_handled {conn: $c} before conn.closed {conn: $c}
  once conn.closed {conn: $c}
  forall conn.closed {conn: $c}:
    never * {conn: $c}
```

### LINKGO-02: Every message is applied exactly once, even across a restart
- evidence: determinism
- scenario: sync
- seeds: 30

```ruby check
forall msg.sent {id: $id}:
  once msg.applied {id: $id}
```

### LINKGO-03: A restarted mac asks once for what it hasn't saved
- evidence: internals, determinism
- scenario: sync
- seeds: 30

```ruby check
forall fault.restart {device: mac}:
  once sync.requested on mac
```

## Bugs

| Bug | From | Caught by |
| --- | --- | --- |
| lag | bugs/lag.patch | LINKGO-02 |
