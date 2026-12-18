package policy

import (
	"net/http"
	"path/filepath"
	"testing"
	"time"
)

func TestConcurrencyLimiterAcquireRelease(t *testing.T) {
	l := NewConcurrencyLimiter()
	if !l.Acquire("alice", 1) {
		t.Fatal("first acquire should succeed")
	}
	if l.Acquire("alice", 1) {
		t.Fatal("second acquire should be rejected at max=1")
	}
	l.Release("alice")
	if !l.Acquire("alice", 1) {
		t.Fatal("acquire after release should succeed")
	}
	if !l.Acquire("bob", 0) || !l.Acquire("bob", 0) {
		t.Fatal("max=0 means unlimited")
	}
	// A duplicate release must not hand out more slots than were acquired.
	l.Release("bob")
	l.Release("bob")
	if !l.Acquire("bob", 1) {
		t.Fatal("unexpected lease left after duplicate release")
	}
}

func TestConcurrencyLimiterLeaseExpiry(t *testing.T) {
	now := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)
	l := NewConcurrencyLimiterWithClock(func() time.Time { return now })
	if !l.Acquire("alice", 1) {
		t.Fatal("first acquire should succeed")
	}
	now = now.Add(concurrencyLeaseTTL - time.Second)
	if l.Acquire("alice", 1) {
		t.Fatal("lease should still be live before TTL")
	}
	now = now.Add(2 * time.Second)
	if !l.Acquire("alice", 1) {
		t.Fatal("expired lease should be reclaimed")
	}
}

func TestStoreConcurrencyLimitsAndRelease(t *testing.T) {
	plain := "cpa_concurrency_key"
	hash, err := HashKey(plain)
	if err != nil {
		t.Fatal(err)
	}
	store := NewStore()
	if err := store.Configure(Config{
		Enabled:   true,
		StateFile: filepath.Join(t.TempDir(), "state.json"),
		Keys: []KeyConfig{{
			ID: "alice", Enabled: true, KeyHash: hash,
			MaxConcurrency: 1,
			Models:         []ModelRule{{Alias: "fast", Provider: "codex", TargetModel: "gpt-5-codex"}},
		}},
	}); err != nil {
		t.Fatal(err)
	}
	headers := http.Header{"Authorization": {"Bearer " + plain}}
	body := []byte(`{"model":"fast"}`)
	first := store.Authenticate("POST", "/v1/chat/completions", headers, nil, body)
	if !first.Allowed || first.ConcurrencyLimited {
		t.Fatalf("first decision = %+v, want allowed", first)
	}
	second := store.Authenticate("POST", "/v1/chat/completions", headers, nil, body)
	if !second.ConcurrencyLimited || second.Allowed || second.Reason != "concurrency_exceeded" {
		t.Fatalf("second decision = %+v, want concurrency exceeded", second)
	}
	store.ReleaseConcurrency("alice")
	third := store.Authenticate("POST", "/v1/chat/completions", headers, nil, body)
	if !third.Allowed || third.ConcurrencyLimited {
		t.Fatalf("third decision = %+v, want allowed after release", third)
	}
}
