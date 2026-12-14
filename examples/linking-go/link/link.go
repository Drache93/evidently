// Package link is the code the linking-go example proves: the same toy
// phone-to-mac link as ../linking/link.js, in Go. The phone sends messages
// over a connection and resends what a dropped connection lost; the mac
// applies each message once and saves what it applied, so after a restart it
// asks only for what it hasn't got. bugs/*.patch put a bug back.
package link

import (
	"fmt"
	"slices"

	"example.com/linking-go/trace"
)

const (
	phone trace.Actor = "phone"
	mac   trace.Actor = "mac"
)

type msg struct {
	id  string
	ref trace.Ref
}

type Link struct {
	conn     int
	inflight []msg
	sent     []string
	durable  map[string]bool // what the mac has saved
	applied  map[string]bool // what the mac has applied in memory
}

func New() *Link {
	l := &Link{durable: map[string]bool{}, applied: map[string]bool{}}
	l.open()
	return l
}

func (l *Link) Conn() int     { return l.conn }
func (l *Link) Sent() int     { return len(l.sent) }
func (l *Link) Inflight() int { return len(l.inflight) }
func (l *Link) Applied() int  { return len(l.applied) }

func (l *Link) open() {
	l.conn++
	phone.Emit("conn.opened", trace.Data{"conn": l.conn, "peer": "mac"})
}

func (l *Link) apply(m msg) {
	if l.applied[m.id] {
		return
	}
	l.applied[m.id] = true
	mac.Emit("msg.applied", trace.Data{"id": m.id}, m.ref)
	l.durable[m.id] = true
}

func (l *Link) Send() {
	id := fmt.Sprintf("m%d", len(l.sent))
	ref := phone.Emit("msg.sent", trace.Data{"id": id, "conn": l.conn})
	l.sent = append(l.sent, id)
	l.inflight = append(l.inflight, msg{id, ref})
}

func (l *Link) Deliver() {
	m := l.inflight[0]
	l.inflight = l.inflight[1:]
	l.apply(m)
}

// Dropped: the connection dropped under the phone.
func (l *Link) Dropped() {
	phone.Emit("conn.error_handled", trace.Data{"conn": l.conn})
	phone.Emit("conn.closed", trace.Data{"conn": l.conn})
	// Whatever was on the wire is lost; the phone resends it on a new connection
	lost := l.inflight
	l.inflight = nil
	l.open()
	for _, m := range lost {
		l.inflight = append(l.inflight, msg{m.id, phone.Emit("msg.resent", trace.Data{"id": m.id, "conn": l.conn})})
	}
}

// Restarted: the mac restarted, and keeps only what it saved.
func (l *Link) Restarted() {
	l.applied = map[string]bool{}
	for id := range l.durable {
		l.applied[id] = true
	}
	// The mac asks for everything it hasn't saved, and the phone sends it again
	ref := mac.Emit("sync.requested", trace.Data{"have": len(l.durable)})
	for _, id := range l.sent {
		onWire := slices.ContainsFunc(l.inflight, func(m msg) bool { return m.id == id })
		if !l.durable[id] && !onWire {
			l.inflight = append(l.inflight, msg{id, phone.Emit("msg.resent", trace.Data{"id": id, "conn": l.conn}, ref)})
		}
	}
}

func (l *Link) Flush() {
	for len(l.inflight) > 0 {
		l.Deliver()
	}
}
