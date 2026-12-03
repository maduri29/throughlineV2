# Throughline verification

Scope: `dot/throughline-engineering`, based on `35f5515c`. These are
manual proofs of named properties under explicit preconditions, plus a
counterexample and regression ledger. They are not a proof of the whole app.

## Core invariants and proofs

### Project scope (`app/src/data/scopes.ts`)

**Claim.** Given a finite graph keyed by nonempty, unique, matching IDs and
an existing project root P, the returned node set is the least set containing
P and closed under (1) parent-to-child reachability and (2) the allowed
incident-edge transitions below. The returned edges are exactly the input
edges induced by that node set.

Define C as the parent descendants of all other project roots, including
those roots. An incident edge can grow the kept set only if the other vertex
exists and is outside C, and the endpoints are scene-to-non-container,
non-container-to-non-container, or scene-to-parentless-scene via
`flashback_of`. The edge is traversed in either direction, subject to these
source/destination predicates. Containers are projects, episodes, and scenes.

**Proof.** P is the sole seed; every later enqueue has a closure-rule witness
whose source was already discovered. By induction, the worklist never
discovers a vertex outside the least closed set. Each ID is enqueued at most
once; on dequeue every admissible outgoing transition is inspected. Thus a
finite worklist drains, and no permitted successor remains missing. Both
inclusions establish equality. The last filter retains an edge iff both
endpoint IDs are kept, so there are no dangling output edges under the
preconditions. The parent and incident indexes make total work O(V + E) with
amortized constant-time map/set operations.

**Ownership corollary.** If all project roots are top-level (no parent)
and the graph gives each vertex at most one parent, P's scope has no vertex
in C. P is outside C; incident transitions explicitly skip C; a child of a
vertex outside C cannot be in C unless it is an other project root, which
cannot be a child by assumption. This is a data-model invariant, not an
authorization boundary: unclaimed legacy nodes can intentionally appear in
more than one scope.

### Episode scheduling (`app/src/data/scopes.ts`)

**Claim.** With globally unique nonempty node IDs and representable integral
day numbers (including sufficient headroom for every assignment), the
set-based scheduler returns each undated scene once, no dated scenes, and
strictly increasing consecutive days from
`max(1, 1 + max(dated scene days))`. It visits episodes in input order,
honors the first valid occurrence of each of their undated children in
`order`, then their remaining undated children in input order, then the
remaining undated scenes in input order.

**Proof.** Only undated scenes are added to the unscheduled list or to its
per-parent index. Every emission comes from these collections; `place`
guards and records the ID before emitting, so repeated order IDs and later
passes do not emit again. The final pass considers every undated scene,
giving completeness. Exactly one increment occurs per emission, so with
safe-integer headroom the assigned days are consecutive, exceed all dated
days, and are unique. A sibling may be scanned a constant number of times,
and each explicit order item incurs a constant-time lookup: O(N + L) work,
where L is the sum of episode-order lengths, not the previous repeated
array-membership scan.

### Undo/redo (`app/src/data/ops.ts`)

**Claim.** A well-formed graph batch followed by its inverse restores its
starting graph in the semantic sense described below. Redo restores the
forward result if the starting state is restored and the same batch is
reapplied without interference.

**Proof.** An add targets a fresh ID, so the matching delete removes exactly
what was added. A delete targets existing IDs and captures the complete
prior records; a node delete must also capture all incident edges. Its
inverse re-adds the nodes before the edges. A patch targets an existing
record and saves the prior value for every changed key; applying that prior
patch restores the changed keys and leaves the others alone. These
one-operation inverses apply to consecutive pre/post states. For a batch
of k operations, cancel the last operation first, leaving the forward
prefix of length k−1, and induct. This does not cover arbitrary graphs or
malformed logs: an add that overwrites an existing ID, or incomplete prior
patch data, invalidates cancellation.

A missing optional key and an own key whose value is `undefined` are
semantic equals here, not structurally equal under `Object.hasOwn`.
Local undo history is persisted through IndexedDB structured cloning,
which preserves an own `undefined` value. A hypothetical JSON stringify
round trip of that patch would drop the key, but is not the local history
path. The batch proof does not establish autosave ordering, cross-project
history isolation, crash atomicity, or cloud sync.

### Queued local persistence (`app/src/data/graphEngine.ts`)

**Claim.** For an active, non-booting engine with a finite stream of edits,
immutable record snapshots and a reliable storage adapter, a drained flush
leaves each touched ID at its last queued state, including absence. For a
failed write, the unfinished generation is eligible for retry; the algorithm
does not promise multi-store transaction atomicity or external-writer isolation.

**Proof.** Each command queues the final value or absence for each touched ID.
The queue entry itself is a fresh identity. A shared in-flight promise
serializes I/O passes. Each pass snapshots its entries, writes its values and
deletions, and acknowledges only entries still equal by identity to the
captured generation. A command arriving during an await overwrites with a new
identity; the completed pass cannot acknowledge it, so a later pass writes it.
A rejected write skips acknowledgement for the pass, so retries can replay
its puts/deletes or their replacements; these adapter operations must be
idempotent per ID. Each history snapshot is taken when enqueued and keyed by
its own project, not read from whichever stack is active when a timer fires.

## Counterexamples and boundaries

| Area                     | Baseline witness                                                                                                                                                                                                                                   | Verification boundary                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heading preset           | Applying the EXT. preset to `INTERIOR COURTYARD` yielded `EXT. ERIOR COURTYARD`; similarly `ESTATE` could lose its first three letters. A time preset also dropped a final dash-delimited location segment even when it was not a recognized time. | Check that only a full prefix token is replaced; title/slug/location behavior across browser layouts is separate.                                             |
| Episode order            | An episode with `order: ["s", "s"]` and one undated child s scheduled s twice. Public `setOrder` and the envelope parser admitted repeated IDs.                                                                                                    | The set-based algorithm above handles repeated order items. It assumes unique graph node IDs.                                                                 |
| Pending deletion         | A previously stored node and its edges could reappear after delete → save → fresh boot: dirty tracking saw absent values, but did not add them to the deletion sets.                                                                               | Verify in a fresh engine using the same adapter, including delete, undo, redo and moved-scene edges.                                                          |
| Mid-save edit            | An older flush captured title “one”; a second edit to “two” arrived while the first storage write awaited. Clearing all dirty IDs at completion could lose “two”.                                                                                  | Gate a storage write deterministically, edit after the gate is entered, then save and reload.                                                                 |
| Project history          | A delayed history callback captured project A's ID, then read the engine's mutable undo/redo stacks after switching to B.                                                                                                                          | Switch before the debounce; each project must reload only its own history. A failed save must not silently discard pending edits when switching.              |
| Scope domain (open)      | A project B structurally parented by project A, with scene S under B, causes A to keep B and S. Calling scope on an absent root P with child S and edge P→S can leave a dangling edge.                                                             | Reject or normalize malformed hierarchy and missing roots before relying on the ownership corollary.                                                          |
| Import IDs (open)        | An envelope can repeat a source ID, including the project ID; the remap table overwrites that mapping. Multiple non-root records with the same source ID are assigned the same new ID.                                                             | `app/src/data/envelope.ts` and `graphEngine.ts::importProject`; require IDs to be globally unique within the envelope.                                        |
| Import reference (fixed) | A reference beat's `sceneId: "s"` remained "s" after import, while the imported scene was assigned a fresh ID.                                                                                                                                     | Import now remaps beat scene links; `graphImport.property.test.ts` checks 16 generated graph sizes. This does not establish a full export/import isomorphism. |
| Day domain (open)        | `readStoryTime` admits any JS number; JSON numeric syntax `1e309` parses to Infinity. With a dated scene at MAX_SAFE_INTEGER, successors lack sufficient integer headroom.                                                                         | Validate finite safe day ranges and enough remaining capacity; no strict-increase proof applies outside that domain.                                          |

## Historical regression coverage

The Mac checkout at the baseline contains 109 reachable commits, including
one merge. A manual review of commit subjects and candidate bodies
classified 32 behavior-correction commits by their primary behavior;
editorial, deployment and test-harness fixes are separate. Scoped GitHub
issue/PR queries returned no results. Commit count is not distinct-bug count
or test coverage.
A property test checks many inputs against an independent oracle or
invariant; a single UI snapshot or replay is a regression example, not
a property test.

On the Mac, the baseline had 140 passing unit tests. The two added property
files passed 12 tests with 4,685 assertions in a focused run: 6 core
property tests and 6 persistence tests. The persistence suite exercises
125 generated histories and 375 reopen checks; four focused failures were
observed on the baseline before the persistence changes. The separate import and
beat property files passed 3 tests with 1,400 assertions.

| History / behavior                                                                                   | Current or targeted coverage                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Graph apply/invert, reachability, timeline scheduling and slug parsing                               | Existing `ops.test.ts`, `scopes.test.ts`, and `scriptHeading.test.ts` examples; seeded checks in `throughline.property.test.ts` target round trips, scope noninterference, scheduling uniqueness, preset preservation, and library suggestion order.                                                                                                                                          |
| IndexedDB reconnect `43dc73bd`, blocked upgrade `f1b31379`, confirmed deletion/tombstones `df148ed9` | Some existing `verify-ui`, library and login examples; `graphPersistence.property.test.ts` covers local stateful persistence; it does not prove IDB upgrade or remote tombstone behavior.                                                                                                                                                                                                     |
| `0ed91296` no pull over unpushed edits; `3588f7e1` no auth redirect loop                             | Retain current outcomes, not superseded implementations; `sync.test.ts` and `sync-protocol.test.ts` are starting points. Need generated interleavings and finite AuthGate settle checks.                                                                                                                                                                                                      |
| `a26860c0`, `3245de2e`, `274221d5` heading/title, touch, location sync                               | Pure heading property checks do not exercise the editor or location graph UI; browser input/commit matrix remains separate.                                                                                                                                                                                                                                                                   |
| `35f5515c`, `59b4dd6b`, `55a88aec`, `e56da415` responsive scene rail, sheets and research grid       | `verify-mobile` and `verify-ui` provide some examples; generated viewport/input and render-invariant coverage remains open.                                                                                                                                                                                                                                                                   |
| Research beat identity and linking `5a05c1b`, `393b1e3`; browser recovery `de1ff74`                  | At baseline, note `- [x] check camera` became a second completed beat. The grammar now reserves four leading ASCII spaces for notes. `beatProperties.test.ts` checks note round trips and compares the new linear FIFO merge against 512 legacy-matching fixtures. Duplicate names still cannot identify which identical row a user deleted; browser UUID fallback coverage remains separate. |
