# evidently for Go

`github.com/drache93/evidently/go` is evidently's trace format, seeded generator and check language in Go. Use it to write scenarios in Go, and to judge rules inside a Go program where Node isn't there, such as an app that rehearses on a phone.

```
go get github.com/drache93/evidently/go
```

| Package | What it is | Same as |
| --- | --- | --- |
| `scenario` | reads `EVIDENTLY_SEED`, `EVIDENTLY_TRACE`, `EVIDENTLY_SCENARIO` and `EVIDENTLY_CHAOS`, gives a seeded rng and a recorder, writes the trace on `Close` | `evidently/scenario` |
| `trace` | trace v1: record, write, parse, strict and causal hashes | `evidently/trace`, `lib/traces.js` |
| `rng` | sfc32 seeded through splitmix32: seed 7 makes the same choices in Go as in JavaScript | `evidently/rng` |
| `check` | the check language (`expect`, `once`, `never`, `never … until`, `before`, `count`, `forall … where`) and `Judge`, which gives a rule's verdict over runs | `lib/lang.js`, `lib/evaluate.js`, `lib/check.js` |

A Go scenario for `evidently run`:

```go
func main() {
	s := scenario.Start()
	defer s.Close()
	sent := s.Emit("phone", "msg.sent", map[string]any{"id": "m0"})
	if s.Rand.Bool(0.3) {
		s.Fault("restart", map[string]any{"device": "mac"})
	}
	s.Emit("mac", "msg.applied", map[string]any{"id": "m0"}, sent)
}
```

with `"command": "go run ./scenarios/{scenario}"` in `evidently.json`.

`check` judges check rules only. Commands, path coverage, chaos rules, lanes and the manifest stay with the `evidently` CLI.

## Kept the same as the JavaScript

`check/testdata/cases.json` holds parse, evaluate and judge cases. `check/testdata/gen.cjs` runs them through this repo's JavaScript and writes `golden.json`; `go test ./...` holds the Go code to it, and `npm test` fails when the JavaScript no longer gives the goldens. A change to the language therefore lands with its goldens:

```
node go/check/testdata/gen.cjs > go/check/testdata/golden.json
(cd go && go test ./...)
```

To pin a new behaviour, add a case to `cases.json` first.
