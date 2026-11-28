# Proof canvas

Open a project from Projects, or visit `/?view=canvas&project=example`. Drag the background to pan, scroll to zoom, and shift-click nodes to drag a selection together. Enter a node ID or title in Find node and press Enter to center it. Review & export downloads the project graph as JSON.

## Revisions and storage

The local browser stores one graph per project under `autovisa.proof-canvas.v1.<project-id>`. Node IDs survive edits. Each node records the statement revision and context revision, with independent statement, proof and alignment statuses. Inference routes name their conclusion, premise IDs and use (joint premises, alternative route or definition dependency). A route never certifies a conclusion.

Every accepted patch advances the graph revision. A patch binds its base graph revision and target ID. An old proposal remains readable and must be recreated before it can be applied to a newer graph. Accepted mathematical or premise changes invalidate downstream contexts. Layout changes do not advance the mathematical revision. Undo and redo of accepted changes are available during the current canvas session.

Existing project records and run evidence keep their original formats. Open History → Review run candidates to propose individual legacy claims from the selected run's published IR. The adapter retains the run, edition and source step ID. An imported claim starts unchecked. Inspect and add its routes through Edit statement. The case_11 example graph illustrates the open service-to-completion bridge in example run 3.

## Agent and checker boundary

The same-origin `POST /api/openai/canvas-agent` endpoint uses the project's existing OpenAI configuration. A user-started task records the project, node ID, node revision, graph revision, the node's immutable context snapshot, strategy, prompt, task ID and status. The endpoint returns a reply and optionally a proposed replacement for one statement, formula, formal declaration or proof script. Proposals need explicit acceptance. New nodes and route proposals can be composed manually.

The canvas submits a target-scoped snapshot to the local Rocq checker. Accepted model inputs are recorded in the target context. Unconfirmed inputs block dependent checks. Model text does not become a trusted Rocq axiom. Any assumptions needed in a formal proposition must be represented in its formal statement. A green proof node has kernel evidence for that formal proposition.

PDF and manual reasoning runs share the same role mapping. Definition and Assumption appear under System model. A missing deduction remains a Lemma with Gap status. Model acceptance and proof progress have separate counters. Older ambiguous steps retain their role until reviewed.

## Local verification

Run `node --test tools/proof-graph.test.cjs` and `node tools/serve-prototype.cjs --port 8769` from the repository root.
