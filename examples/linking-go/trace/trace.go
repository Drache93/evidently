// Package trace writes evidently trace v1 events: one JSON object per line,
// appended to the file evidently names in EVIDENTLY_TRACE. With no EVIDENTLY_TRACE
// (outside an evidently run) every Emit is a no-op, so the code under test can
// call it unconditionally.
//
// This is the whole of what a Go project needs from evidently: no library, just
// the NDJSON format from docs/spec.md section 1.
package trace

import (
	"encoding/json"
	"os"
	"sync"
	"time"
)

// Ref names one event, [actor, lseq], to pass as the cause of a later one.
type Ref struct {
	Actor string
	Lseq  int
}

func (r Ref) MarshalJSON() ([]byte, error) { return json.Marshal([]any{r.Actor, r.Lseq}) }

// Data is an event's payload.
type Data map[string]any

var (
	mu    sync.Mutex
	file  *os.File
	seq   int
	lseqs = map[string]int{}
)

func init() {
	if p := os.Getenv("EVIDENTLY_TRACE"); p != "" {
		f, err := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o644)
		if err != nil {
			panic(err)
		}
		file = f
	}
}

// Enabled reports whether events are being written.
func Enabled() bool { return file != nil }

// Emit records one event on actor and returns its Ref. Safe from any goroutine:
// seq counts over the whole file, lseq per actor.
func Emit(actor, typ string, data Data, cause ...Ref) Ref {
	if file == nil {
		return Ref{}
	}
	mu.Lock()
	defer mu.Unlock()
	lseq, ok := lseqs[actor]
	if ok {
		lseq++
	}
	lseqs[actor] = lseq
	if data == nil {
		data = Data{}
	}
	ev := struct {
		V     int    `json:"v"`
		Seq   int    `json:"seq"`
		Actor string `json:"actor"`
		Lseq  int    `json:"lseq"`
		Type  string `json:"type"`
		Data  Data   `json:"data"`
		Cause []Ref  `json:"cause,omitempty"`
		At    int64  `json:"at"`
	}{1, seq, actor, lseq, typ, data, cause, time.Now().UnixMilli()}
	seq++
	line, err := json.Marshal(ev)
	if err != nil {
		line, _ = json.Marshal(struct {
			V     int    `json:"v"`
			Seq   int    `json:"seq"`
			Actor string `json:"actor"`
			Lseq  int    `json:"lseq"`
			Type  string `json:"type"`
			Data  Data   `json:"data"`
		}{1, ev.Seq, actor, lseq, typ, Data{"__unencodable": err.Error()}})
	}
	file.Write(append(line, '\n'))
	return Ref{actor, lseq}
}

// Actor is a named emitter, so call sites read phone.Emit("msg.sent", …).
type Actor string

func (a Actor) Emit(typ string, data Data, cause ...Ref) Ref {
	return Emit(string(a), typ, data, cause...)
}

// Close flushes and closes the trace file. Call it before the scenario exits.
func Close() {
	mu.Lock()
	defer mu.Unlock()
	if file != nil {
		file.Close()
		file = nil
	}
}
