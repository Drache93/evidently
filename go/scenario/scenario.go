// Package scenario is scenario.js for Go: it reads the seed and trace file that
// `evidently run` passes a scenario command, gives the scenario a seeded rng and a
// recorder, and writes the trace when the scenario closes.
//
//	func main() {
//		s := scenario.Start()
//		defer s.Close()
//		ref := s.Emit("phone", "msg.sent", map[string]any{"id": "m0"})
//		...
//	}
package scenario

import (
	"os"
	"strconv"

	"github.com/drache93/evidently/go/rng"
	"github.com/drache93/evidently/go/trace"
)

// Scenario is one seeded run.
type Scenario struct {
	Seed int
	Name string
	// Chaos is set when evidently runs the scenario again with faults (EVIDENTLY_CHAOS=1).
	Chaos bool
	Rand  *rng.Rand
	*trace.Recorder
	file string
}

// Start begins the run the environment describes: EVIDENTLY_SEED (1 when unset),
// EVIDENTLY_SCENARIO, and EVIDENTLY_TRACE, the file Close writes. Events carry no
// time, so a seed always writes the same trace.
func Start() *Scenario {
	seed, err := strconv.Atoi(os.Getenv("EVIDENTLY_SEED"))
	if err != nil {
		seed = 1
	}
	return &Scenario{
		Seed:     seed,
		Name:     os.Getenv("EVIDENTLY_SCENARIO"),
		Chaos:    os.Getenv("EVIDENTLY_CHAOS") == "1",
		Rand:     rng.New(seed),
		Recorder: trace.NewRecorder(nil),
		file:     os.Getenv("EVIDENTLY_TRACE"),
	}
}

// Fault records a fault the scenario injects, on the sim actor: fault.<kind>.
func (s *Scenario) Fault(kind string, data any) trace.Ref {
	return s.Emit("sim", "fault."+kind, data)
}

// Close writes the trace, when the runner asked for one.
func (s *Scenario) Close() error {
	if s.file == "" {
		return nil
	}
	f, err := os.Create(s.file)
	if err != nil {
		return err
	}
	if err := trace.Write(f, s.Events()); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}
