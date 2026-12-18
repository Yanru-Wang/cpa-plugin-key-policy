package policy

import (
	"sync"
	"time"
)

// concurrencyLeaseTTL bounds how long an acquire can occupy a slot without a
// matching usage.handle release. CPA always emits usage.handle after a normal
// request, so an expired lease means the host dropped the request (or the
// record was lost); reclaiming it keeps a key from being stuck at its limit.
// Keep it well above the longest realistic request.
const concurrencyLeaseTTL = 30 * time.Minute

// ConcurrencyLimiter tracks in-flight requests per downstream key. A zero or
// negative limit means unlimited. Acquire is called when a request passes all
// other gates; Release is called once, from usage.handle, when it finishes.
type ConcurrencyLimiter struct {
	mu     sync.Mutex
	now    func() time.Time
	leases map[string][]time.Time
}

func NewConcurrencyLimiter() *ConcurrencyLimiter {
	return &ConcurrencyLimiter{
		now:    time.Now,
		leases: make(map[string][]time.Time),
	}
}

func NewConcurrencyLimiterWithClock(now func() time.Time) *ConcurrencyLimiter {
	l := NewConcurrencyLimiter()
	if now != nil {
		l.now = now
	}
	return l
}

func (l *ConcurrencyLimiter) Acquire(id string, max int) bool {
	if max <= 0 {
		return true
	}
	now := l.now().UTC()
	l.mu.Lock()
	defer l.mu.Unlock()
	kept := l.pruneLocked(id, now)
	if len(kept) >= max {
		l.leases[id] = kept
		return false
	}
	l.leases[id] = append(kept, now)
	return true
}

func (l *ConcurrencyLimiter) Release(id string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	leases := l.leases[id]
	if len(leases) == 0 {
		return
	}
	l.leases[id] = leases[:len(leases)-1]
}

// Reset drops every lease for a key, e.g. after an operator edits its limit.
func (l *ConcurrencyLimiter) Reset(id string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.leases, id)
}

func (l *ConcurrencyLimiter) Snapshot() map[string]int {
	now := l.now().UTC()
	l.mu.Lock()
	defer l.mu.Unlock()
	out := make(map[string]int, len(l.leases))
	for id := range l.leases {
		out[id] = len(l.pruneLocked(id, now))
	}
	return out
}

// pruneLocked returns the live leases for id, dropping expired ones. Caller
// must hold the mutex.
func (l *ConcurrencyLimiter) pruneLocked(id string, now time.Time) []time.Time {
	leases := l.leases[id]
	kept := leases[:0]
	for _, at := range leases {
		if now.Before(at) || now.Sub(at) >= concurrencyLeaseTTL {
			continue
		}
		kept = append(kept, at)
	}
	return kept
}
