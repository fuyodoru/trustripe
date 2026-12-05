# Trustripe prototype

## Who pays for Trustripe?

Trustripe gives AI platforms a way to check the full purchase commitment
before an agent's payment reaches Stripe. It compares the customer's task
with the all-in checkout amount and renewal terms, so a hidden delivery fee
or subscription cannot quietly change “€30, just this once” into €35 today
or a recurring charge. The first paying customer is an AI platform that
controls checkout and already uses Stripe. We'd start with a paid pilot for
one checkout flow.

This branch adds a standalone Next.js prototype alongside the original FastAPI application. The original implementation is still available through `main.py` / `index.html`; its setup guide is preserved in [README_FASTAPI.md](README_FASTAPI.md).

## Try this version

Requires **Node 22.13+** (Node 24 recommended).

```sh
git clone --branch ahmet/agent-payments-prototype https://github.com/fuyodoru/trustripe.git trustripe-ahmet
cd trustripe-ahmet
npm ci
npm run setup
npm run dev
```

Open **http://127.0.0.1:3000**. If port 3000 is occupied, use the URL printed by Next.js.

No external keys are needed to try the demo. Start with **Subscription substitution**, then run **One-time credit pack** using the same signed mandate. Open **Other checkout scenarios** for the original four flows. The inspector explains each decision and the control panel shows the remaining authority.

Payment execution is explicitly simulated until Stripe test keys are configured. Banking data is an explicitly labeled fixture until OBP connectivity and consent are configured. Signed mandate checks, budget reservation, risk scoring and audit records are real local application behavior. The proposed goal-protection / automatic recovery extension discussed during brainstorming is **not included** in this snapshot.

Each developer gets a separate SQLite database and fresh signing secrets from `npm run setup`. No credentials, local accounts, card details, session cookies or generated database files are shared in this branch.

For an existing checkout of this fork:

```sh
git fetch origin
git switch --track origin/ahmet/agent-payments-prototype
npm ci
npm run setup
npm run dev
```

The `main` branch continues to contain the original app. No merge is needed to evaluate this prototype.

---

# Trustripe

An adaptive payment security gateway for people and their AI shopping agents. Signed spending mandates establish authority; open banking context informs explainable risk; Stripe test-mode PaymentIntents execute permitted payments.

## Run locally

Requires Node **22.13+** (Node 24 recommended; uses built-in SQLite), npm, and a writable local directory.

```sh
npm install
npm run setup
npm run dev
```

Open **http://127.0.0.1:3000**. Keep the terminal running. `npm run` on its own only lists scripts.

The app works without external keys using **explicitly labeled banking fixtures and payment simulations**. Cryptographic mandate verification, request validation, risk assessment, audit logging, idempotency and SQLite authority reservations run normally. Simulations never invent Stripe PaymentIntent IDs or claim to authenticate a cardholder.

`npm run setup` creates `.env.local` with two random signing secrets, preserving an existing file. Never commit this file. Restart Next after changing integration credentials. `npm run build && npm start` runs a production build. Webpack is selected because this execution environment blocks the local IPC ports Turbopack uses during builds.

## Enable Stripe test payments

In `.env.local`, set matching keys from the same Stripe sandbox:

```dotenv
STRIPE_SECRET_KEY=sk_test_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
```

Live keys are rejected server-side. The secret never reaches the browser. Enable card payments in that sandbox. Restart the server.

1. Select **Silent VIP**, then **Run Silent VIP**. Complete the Stripe Payment Element using test Visa **4242 4242 4242 4242**, any future expiry and any 3-digit CVC. The inspector should show the real `pi_...` and `succeeded`.
2. Select **False Positive Rescue**. Use **4000 0000 0000 3220** to exercise Stripe test 3DS. Complete Stripe's challenge. After `requires_capture` appears, click **Approve & capture**. Manual capture is a funds hold, not authentication. Real issuers can use frictionless authentication; an interactive challenge is not guaranteed outside the test scenario.
3. In **AI agent control**, choose **Set up test card**. Explicitly consent, complete the SetupIntent, then approve a €60 grocery mandate. The gateway can now confirm agent payments off-session. Issuer-required authentication pauses execution for human intervention. If no card is saved, the UI clearly requests an on-session fallback instead.

For a standalone test API smoke check after adding keys:

```sh
npm run stripe:verify
```

This creates a €4.50 **test-only** PaymentIntent with Stripe's documented `pm_card_visa`. It prints only the ID, actual status and test-mode flag; no keys. This verifies account access separately from the browser checkout.

For webhook reconciliation:

```sh
stripe listen --forward-to http://127.0.0.1:3000/api/stripe/webhook
```

Add the CLI's signing secret to `STRIPE_WEBHOOK_SECRET` and restart. Webhook signatures and `livemode` are checked. Duplicates are ignored, current Stripe state is retrieved to tolerate reordered events, and reservations reconcile once. Webhooks are optional for a local interactive demo: **Refresh status** also reconciles.

## Two-minute jury demo

1. Open **Judge Inspector**. The customer instruction is: “Order flowers for my mum. Up to €30 total. Just this once.” Approve the prefilled €30, one-purchase florist mandate with subscriptions disabled.
2. Select **The €10 delivery surprise** and run it. The offer is a €25 bouquet plus €10 delivery. Trustripe calculates €35 due today, fails the €30 limit, and creates no PaymentIntent.
3. Select **The monthly renewal**. It is €25/month plus €10 delivery today, despite the one-time instruction. The inspector shows both the €35 initial total and monthly renewal terms; the mandate blocks it before Stripe.
4. Select **A purchase within the request**. The €25 pickup bouquet is one-time and within budget. With matching Stripe test keys, complete the Payment Element and show the actual PaymentIntent. Without keys, the outcome is labeled as a simulation.
5. Open **AI agent control** and run the prefilled flower instruction. With an OpenAI key, the agent reads the price, delivery fee and renewal terms, explains why delivery is over budget, and asks before changing the order. The signed gateway mandate independently blocks any mismatched purchase. Without a key, the scripted fallback submits the delivery offer to demonstrate the same server-side block.

The gateway derives product price, fees and billing terms from a trusted local offer catalogue using the submitted product ID. The browser and AI cannot set or override those terms. Stripe only receives the final server-priced amount after authorization passes. Recurring billing execution is unsupported; monthly offers cannot fall through to the one-time Stripe adapter.

### Other checkout scenarios

Prepare for the grocery scenarios: approve a **€60 / 1 purchase / groceries / Mercato Verde** mandate, and save a test card if demonstrating off-session execution. Open Judge Inspector. Rehearse Stripe's authentication dialog beforehand.

| Scenario | Request | Expected result using fixture context | Payment path |
| --- | --- | --- | --- |
| Silent VIP | €4.50 known coffee merchant | ALLOW, risk 10 | Automatic capture |
| False Positive Rescue | €1,200 new travel merchant | STEP_UP, risk 60 | Stripe authentication, manual capture |
| Authorized AI Agent | €45 grocery cart, signed €60 mandate | ALLOW, risk 10 | Off-session if saved; otherwise labeled on-session fallback |
| Rogue Agent | Same agent requests €85 against €60 authority | BLOCK with precise authorization violations | No PaymentIntent |

Click each scenario and **Run**; explain the trace from authority to context to decision. Show Stripe's actual status and ID, then the remaining mandate budget. Run the rogue scenario last against the same mandate. After an allowed €45 purchase, remaining total authority is €15; an €85 request exceeds both the per-purchase and remaining total constraints. The final decision is always calculated by the gateway, never by the scenario ID.

With no keys, the same engine produces the decisions and labels outcomes `simulated_*`. For the step-up simulation, **Simulate verification** completes only a simulation. It does not imitate biometric or 3DS authentication.

Repeated attempts contribute to server-side velocity scoring (six or more requests/minute), so rapid rehearsals can legitimately increase risk. A new customer session needs a new signed mandate. Mandate bearer credentials stay in React memory; after reloading the page, approve a fresh mandate from the control panel. Old mandates remain revocable and expire normally.

## Open Bank Project

The server adapter uses the MCP SDK's Streamable HTTP transport. Run:

```sh
npm run obp:probe
```

It connects to `OBP_MCP_URL`, discovers tool names and **actual input schemas**, attempts Account/Transaction endpoint discovery when supported, and fetches schemas for configured endpoint IDs. No REST version or private account path is assumed.

Current upstream OBP-MCP uses `list_endpoints_by_tag` → `get_endpoint_schema` → `call_obp_api(endpoint_id, path_params, ...)`. Configure `OBP_BALANCE_ENDPOINT_ID` and `OBP_TRANSACTIONS_ENDPOINT_ID` only after reviewing the deployed discovery results. Set `OBP_BANK_ID`, `OBP_ACCOUNT_ID` and `OBP_VIEW_ID` to your consented sandbox account. Authentication can require `OBP_ACCESS_TOKEN` for MCP OAuth and/or `OBP_CONSENT_JWT` for consent mode. The MCP server's own authentication and its downstream OBP authorization are separate. A reachable server does not establish access to private banking data.

Responses are normalized only when they contain supported balance and transaction fields in the same currency. Unsupported schemas, missing consent, missing credentials or failed requests are reported. With `DEMO_MODE=true`, an explicit synthetic fixture is used and displayed. With demo mode off, banking context is unavailable and adds conservative risk; demo session enrollment and scenario controls are disabled. Responses cache for 30 seconds. This single-account sandbox adapter is **not** multi-customer banking identity infrastructure. `OBP_API_URL` is reserved for a future verified REST adapter; no unverified REST fallback is called.

## Agent

With no `LLM_API_KEY`, the UI labels the agent **Scripted fallback**. It chooses the fixed €45 grocery basket (or €85 premium basket for a negative test); it does not pretend to interpret arbitrary shopping instructions. To enable the OpenAI tool-calling implementation, set `LLM_API_KEY` and `LLM_MODEL`. Tools expose the local catalogue, one gateway submission, and the result of that submission. The model sees only delegated shopping constraints and never bank histories, Stripe tools, signing secrets or credentials. All tool-selected product IDs and quantities are validated and repriced server-side. LLM integration is unverified until tested with a key.

## Architecture and security model

- **Next App Router / TypeScript / Tailwind:** checkout, agent controls and Judge Inspector.
- **HTTP-only signed demo session:** unique customer per browser; SameSite Strict cookies and same-origin mutation checks. Enrollment is intentionally open only in this local demo. This is not production identity verification.
- **jose HS256 mandates:** issuer, audience, expiration, customer, independent signed agent credential, amount, cumulative budget, currency, merchant, category, subscription, purchase count and revocation checks. Only the session owner's explicitly approved request can issue a mandate. The agent has no issuance tool.
- **SQLite `BEGIN IMMEDIATE`:** duplicate request claim plus budget/purchase reservation in one transaction. Committed or pending authority counts against cumulative limits. Successful/canceled outcomes reconcile once. Ambiguous network outcomes retain reservations; **Retry original payment** reuses the same Stripe idempotency key and checks that authority remains active. Revocation/expiry prevents new execution and manual capture; already completed payments are not reversed.
- **Deterministic risk:** baseline 20, new merchant +15, unusual amount +25, request velocity +20, declared demo location anomaly +15, unverified automation +25, missing/incompatible context +15, known merchant −10. Authorized automation receives no speed penalty. Context is independent of spending authority; nationality is never a feature. Declared behavioral telemetry is untrusted demo input, not identity proof. Headroom warnings do not independently add fraud risk.
- **Offer terms:** The server catalogue fixes the merchant, price and recurrence for each product ID. The inspector reports verified agent identity separately from purchase authorization.
- **Payment ownership:** only the owning session can refresh, capture, cancel or retry an intent. Capture requires Stripe `requires_capture` and active authority. No Stripe request occurs on pre-authorization blocks. Integer minor units and server catalogue prices are mandatory. Stripe metadata contains only transaction/actor/risk/mandate identifiers.
- **Saved cards:** SetupIntent with recorded consent and customer binding. No card numbers are stored. No subscription billing or account registration is implemented.

The optional minimum remaining balance checks the retrieved snapshot, not a live reservation on the bank account. OBP is financial context only; it cannot guarantee funds availability or reserve settlement funds. Mandate reservation is local spending authorization. Failed or pending real payments should be reconciled or canceled; never manually free a reservation with an unknown Stripe outcome. An expired session should be renewed by reopening the demo, not by sharing credentials.

## Validation and integration status

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

See `PROGRESS.md` for checks actually run and external integration blockers. The tests cover valid/invalid/expired/revoked mandates; bindings; limits; currency, merchant, category and subscription restrictions; duplicate and concurrent attempts; risk thresholds; missing context; blocked payments avoiding Stripe; off-session authentication required; capture/cancellation and idempotent reconciliation. Adapter tests mock Stripe and banking; they are not evidence of real provider success.

Reference documentation: [Stripe PaymentIntents](https://docs.stripe.com/api/payment_intents), [3D Secure](https://docs.stripe.com/payments/3d-secure), [test cards](https://docs.stripe.com/testing), [manual capture](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method), [SetupIntents](https://docs.stripe.com/api/setup_intents), [OBP-MCP](https://github.com/OpenBankProject/OBP-MCP), [OBP routing](https://github.com/OpenBankProject/OBP-MCP/blob/main/docs/HYBRID_ROUTING.md).
