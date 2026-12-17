package scenario

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/drache93/evidently/go/rng"
	"github.com/drache93/evidently/go/trace"
)

func TestStartReadsWhatTheRunnerPasses(t *testing.T) {
	file := filepath.Join(t.TempDir(), "t.ndjson")
	t.Setenv("EVIDENTLY_SEED", "7")
	t.Setenv("EVIDENTLY_TRACE", file)
	t.Setenv("EVIDENTLY_SCENARIO", "sync")
	s := Start()
	if s.Seed != 7 || s.Name != "sync" {
		t.Fatalf("seed %d name %q", s.Seed, s.Name)
	}
	if got, want := s.Rand.Float(), rng.New(7).Float(); got != want {
		t.Fatalf("rand %v, want seed 7's %v", got, want)
	}
	cause := s.Emit("phone", "msg.sent", map[string]any{"id": "m0"})
	s.Emit("mac", "msg.applied", map[string]any{"id": "m0"}, cause)
	s.Fault("restart", map[string]any{"device": "mac"})
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	src, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	evs, err := trace.Parse(src, file)
	if err != nil {
		t.Fatal(err)
	}
	if len(evs) != 3 || evs[1].Cause[0] != cause || evs[2].Actor != "sim" || evs[2].Type != "fault.restart" {
		t.Fatalf("trace: %+v", evs)
	}
}

func TestStartOutsideTheRunner(t *testing.T) {
	t.Setenv("EVIDENTLY_SEED", "")
	t.Setenv("EVIDENTLY_TRACE", "")
	s := Start()
	if s.Seed != 1 {
		t.Fatalf("seed %d, want 1 as scenario.js gives", s.Seed)
	}
	s.Emit("a", "x", nil)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
}
