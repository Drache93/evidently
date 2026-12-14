# Contract: toy-linking@0

A toy phone-to-mac link ([link.js](link.js)), with the shape of two bugs a real linking review found, and one that only shows when two versions meet. It's here to show the checker catching them: `evidently run linking --bug lag` puts one back, and `evidently prove linking` checks that every bug under [Bugs](#bugs) is caught.

## Events

| Event | Emitted by | Data | Means |
| --- | --- | --- | --- |
| `conn.opened` | phone | `conn`, `peer` | the phone opens a connection |
| `conn.error_handled` | phone | `conn` | the phone handles the connection's error |
| `conn.closed` | phone | `conn` | the phone closes the connection |
| `msg.sent` | phone | `id`, `conn` | the phone sends a message |
| `msg.resent` | phone | `id`, `conn` | the phone sends a message again |
| `msg.applied` | mac | `id` | the mac applies a message |
| `sync.requested` | mac | `have` | the mac asks for what it hasn't saved |
| `fault.drop` | sim | `conn` | the connection drops |
| `fault.restart` | sim | `device` | a device restarts |

## Rules

### LINK-01: A dropped connection is handled, closed once, and then left alone
- evidence: internals, determinism
- guard: dropped connections were handled before the restart fix, and still must be
- scenario: sync
- seeds: 30

```ruby check
forall fault.drop {conn: $c}:
  conn.error_handled {conn: $c} before conn.closed {conn: $c}
  once conn.closed {conn: $c}
  forall conn.closed {conn: $c}:
    never * {conn: $c}
```

### LINK-02: Every message is applied exactly once, even across a restart
- evidence: determinism
- scenario: sync
- seeds: 30

```ruby check
forall msg.sent {id: $id}:
  once msg.applied {id: $id}
```

### LINK-03: A restarted mac asks once for what it hasn't saved
- evidence: internals, determinism
- guard: the mac asked for what it lacked after a restart before this change too, and still must
- scenario: sync
- seeds: 30

This rule began as "the link feels instant", with `- evidence: human`: a gap, which evidently reports as not met until it has a check. It was closed by naming what the feeling rests on, an event the code emits.

```ruby check
forall fault.restart {device: mac}:
  once sync.requested on mac
```

### LINK-04: The last version and this one apply the same messages
- evidence: determinism
- guard: the last two versions agreed before this change too, and still must
- lane: mixed
- scenario: compat
- seeds: 5

```ruby check
forall msg.applied {id: $id} on old-mac:
  once msg.applied {id: $id} on mac
```

## Bugs

The bugs these rules exist to catch. Each runs on the lanes of the rules that catch it: renamed-ids is caught on the mixed lane only, where the last build (`OLD`) meets the code with the bug put back. Here they are small patch files, because this example lives inside evidently's own repo. In a real repo, name the commit that fixed the bug (`fix <sha>`), or save the patch to the `evidently-bugs` branch with `evidently bug save` (`ref <name>`), so main never carries them.

| Bug | From | Caught by |
| --- | --- | --- |
| lag | bugs/lag.patch | LINK-02 |
| no-error-listener | bugs/no-error-listener.patch | LINK-01 |
| renamed-ids | bugs/renamed-ids.patch | LINK-04 |
