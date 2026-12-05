# TrustRail progress

Updated 5 December 2026 after the final verification pass.

## Completed

- [x] Inspect repository (empty at start).
- [x] Next.js App Router, TypeScript, Tailwind, Lucide UI and responsive app shell.
- [x] Checkout, AI agent control panel and Judge Inspector.
- [x] HTTP-only signed customer sessions with same-origin mutation checks.
- [x] jose-signed spending mandates and separately signed agent identity credentials.
- [x] Customer/agent binding, signature, issuer, audience, expiry, revocation, per-purchase/cumulative limits, currency, category, merchant, subscription and purchase-count checks.
- [x] SQLite transaction records, audit events and atomic spending/purchase reservations.
- [x] Deterministic explainable risk and authorization-first decision routing.
- [x] Four scenario controls calling the real gateway; no scenario-specific decision overrides.
- [x] Stripe SDK adapter: automatic/manual capture, requested 3DS, Stripe Elements confirmation, actual status retrieval, customer-owned capture/cancel, idempotent retry.
- [x] SetupIntent and consent flow for saved test cards and off-session payments, with human intervention/on-session fallback.
- [x] Signed webhook verification, event deduplication and current-state reconciliation.
- [x] MCP Streamable HTTP connectivity probe, tool/schema discovery, endpoint discovery and configurable consented-account retrieval.
- [x] Explicit banking fixtures and payment simulations. Simulations never generate PaymentIntent IDs.
- [x] Restricted OpenAI tool-calling agent implementation and clearly labeled scripted fallback.
- [x] Mandate approval, remaining budget, usage history and revocation interface.
- [x] Random local signing-secret setup and README with setup/security/exact demo instructions.

## Verified

- `npm test`: **61 tests pass**, 5 suites.
- `npm run lint`: passes.
- `npm run typecheck`: passes. Incremental cache disabled for this command to avoid stale Next dev-generated filenames after server restarts.
- `npm run build`: passes, Next.js 16.5.0 with Webpack, all 18 routes generated.
- Browser (local Edge): session enrollment, Silent VIP ALLOW / score 10, False Positive Rescue STEP_UP / score 60, explicitly simulated verification, approved €60 mandate, €45 agent ALLOW / score 10, €85 rogue BLOCK / no PaymentIntent, remaining mandate budget €15.
- Browser: scripted shopping agent searches catalogue and submits through gateway; audit/usage feed updates correctly.
- Browser: 390 × 844 phone layout and desktop layout checked; temporary viewport reset.
- Fixed a browser-discovered localhost/127.0.0.1 origin-normalization issue and added regression tests.
- Tests include concurrency, idempotency, ambiguous outcomes, revocation before retry/capture, webhook signatures/replay/bindings, unverified actors, Stripe authentication-required handling and conservative missing/incompatible banking context.

## External integrations still unverified

- **Stripe:** no test secret or publishable key supplied. Real test PaymentIntents, interactive 3DS and saved-card/off-session execution have not been verified against Stripe. Adapter tests use mocks. Add matching keys to `.env.local`, restart, and follow README. `npm run stripe:verify` is available for a real test-mode smoke check.
- **OBP:** `npm run obp:probe` was attempted and returned `connected:false` / `fetch failed` from the restricted execution shell. No sandbox token, account, endpoint IDs or consent supplied. Upstream authentication/routing docs were reviewed; deployed schemas and actual account calls remain unverified. Configure endpoints only after discovery. Fixture data is explicitly displayed.
- **LLM:** no API key supplied. Scripted fallback verified; live model/tool-calling requests remain unverified.
- **Webhooks:** SDK signature logic and reconciliation verified in automated tests; real Stripe event delivery requires webhook credentials/CLI forwarding.

## Known limits / remaining tasks

- Acceptance criteria requiring a successful real Stripe test payment and actual 3DS flow are pending provider credentials; the app is not being declared fully integrated.
- The OBP adapter binds one configured sandbox account and does not provide production multi-customer banking consent/identity.
- Demo enrollment is deliberately open locally. Production authentication is outside scope. Keep this local; no deployment performed.
- No trained fraud model or calibrated fraud probabilities. Behavioral/location telemetry is illustrative and cannot establish identity.
- Optional minimum balance uses a banking snapshot; it does not reserve bank settlement funds or guarantee live account headroom.
- Agent bearer credentials stay in React memory. Reapprove a fresh mandate after a full browser reload. Existing mandates remain visible/revocable and expire normally.
- Six gateway requests/minute can increase velocity risk during repeated rehearsals. This is actual policy behavior; do not hardcode demonstration outcomes to avoid it.
- An unknown Stripe result retains authority; retry the original intent idempotently or reconcile it. Do not manually release unknown payments.
- Simulated QA transactions and all local database state are excluded from this branch; each developer starts with a fresh database.

## Developer handoff

Start with `README.md`. `npm run setup` preserves existing `.env.local` and generates random signing secrets only when absent. Never print or commit credentials. `.data/`, `.env.local`, build output and `node_modules/` are ignored.

Run `npm run dev`, not `npm run` on its own. The execution sandbox cannot open listening ports; the local development server used for browser QA was started in the user's terminal against the original prototype workspace. Keep it running for the preview. Webpack avoids Turbopack's blocked build-time IPC port requirement.

Risk policy: `src/lib/risk-engine.ts`. Authorization/orchestration: `src/lib/gateway.ts`. Mandates: `src/lib/mandates.ts`. Reservation reconciliation: `src/lib/database.ts`. External execution: `src/lib/payment-service.ts`. OBP discovery: `src/lib/obp.ts`. All gateway decisions are inspectable in the UI.
