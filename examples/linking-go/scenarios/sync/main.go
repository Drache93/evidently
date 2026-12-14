// Drives the toy link through a seeded run: messages sent and delivered in a
// random order, one dropped connection and one mac restart at a moment the
// seed picks. It records what happens and asserts nothing; the contract
// judges the trace.
package main

import (
	"math/rand/v2"
	"os"
	"strconv"

	"example.com/linking-go/link"
	"example.com/linking-go/trace"
)

const sim trace.Actor = "sim"

func main() {
	seed, _ := strconv.ParseUint(os.Getenv("EVIDENTLY_SEED"), 10, 64)
	if seed == 0 {
		seed = 1
	}
	// Every choice goes through this one generator: one seed, one replayable run.
	rng := rand.New(rand.NewPCG(seed, 0x9e3779b97f4a7c15))

	l := link.New()
	const total = 8
	dropped, restarted := false, false

	for step := 0; step < 200; step++ {
		var choices []string
		if l.Sent() < total {
			choices = append(choices, "send")
		}
		if l.Inflight() > 0 {
			choices = append(choices, "deliver", "deliver")
		}
		if !dropped && l.Sent() > 0 {
			choices = append(choices, "drop")
		}
		if !restarted && l.Applied() > 0 {
			choices = append(choices, "restart")
		}
		if len(choices) == 0 {
			break
		}
		switch choices[rng.IntN(len(choices))] {
		case "send":
			l.Send()
		case "deliver":
			l.Deliver()
		case "drop":
			dropped = true
			sim.Emit("fault.drop", trace.Data{"conn": l.Conn()})
			l.Dropped()
		case "restart":
			restarted = true
			sim.Emit("fault.restart", trace.Data{"device": "mac"})
			l.Restarted()
		}
	}
	l.Flush()
	trace.Close()
}
