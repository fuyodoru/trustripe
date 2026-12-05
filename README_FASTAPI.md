# Contextual Step-Up Auth — Hack the Transaction (Milan 2026)

> **Catching fraud without blocking legitimate customers** by fusing real-time session telemetry with **Open Bank Project (OBP)** financial context.

---

## 🎯 The Problem
Traditional payment fraud filters rely on rigid, binary rules (`Allow` or `Decline`). When a loyal customer buys an expensive flight while traveling abroad, legacy rules trigger a false positive—killing conversion and frustrating the user. Conversely, attackers with stolen credentials and automated scripts often slip past static checks before draining an account.

## 💡 Our Solution
**Contextual Step-Up Auth** replaces binary blocking with a **3-Tier Dynamic Friction Router**. Before settling a transaction via Open Bank Project APIs, our engine evaluates:
1. **Banking Context (via OBP Sandbox):** Available balance headroom, account tenure, historical spend velocity, and counterparty/merchant familiarity.
2. **Live Session Telemetry:** Checkout completion speed, paste detection, and IP geolocation consistency.

Depending on the resulting **0–100 Risk Score**, the checkout dynamically adapts:
* **Low Risk (`0–35`):** **Frictionless 1-Click Settlement** — Instant OBP transaction execution with zero prompts.
* **Medium Risk (`36–75`):** **Contextual Step-Up Challenge** — Instead of declining a legitimate edge case (e.g., high-value travel purchase from a foreign IP), the engine generates a lightweight micro-challenge anchored in the user's real OBP transaction history.
* **High Risk (`76–100`):** **Hard Block** — Automated bot/paste behavior paired with high balance depletion immediately halts settlement and surfaces explainable risk factors.

---

## 🏗️ Architecture

```text
┌──────────────────────┐      Session Telemetry      ┌──────────────────────────┐
│   Merchant Checkout  │ ──────────────────────────► │   FastAPI Risk Engine    │
│    (HTML / JS UI)    │ ◄────────────────────────── │  (Dynamic Friction Router)│
└──────────────────────┘   Allow / Step-Up / Block   └────────────┬─────────────┘
                                                                  │
                                           GET Balance & History  │  POST Sandbox Transfer
                                                                  ▼
                                                     ┌──────────────────────────┐
                                                     │ Open Bank Project (OBP)  │
                                                     │     Sandbox API v5.1     │
                                                     └──────────────────────────┘
```

### OBP Sandbox Endpoints Used
* `POST /my/logins/direct` — DirectLogin token authentication.
* `GET /obp/v5.1.0/my/banks/{BANK_ID}/accounts/{ACCOUNT_ID}/account` — Live balance and account metadata retrieval.
* `GET /obp/v5.1.0/my/banks/{BANK_ID}/accounts/{ACCOUNT_ID}/transactions` — Historical counterparty and spend baseline verification.
* `POST /obp/v5.1.0/banks/{BANK_ID}/accounts/{ACCOUNT_ID}/owner/transaction-request-types/SANDBOX_TAN/transaction-requests` — Instant settlement upon risk clearance.

---

## 🚀 Quickstart

### 1. Prerequisites
* Python 3.9+
* An account on the [Open Bank Project API Sandbox](https://apisandbox-portal.openbankproject.com/) (optional—the app includes deterministic fallback profiles if sandbox credentials are omitted).

### 2. Installation
```bash
git clone <your-public-repo-url>
cd hack-the-transaction
pip install fastapi uvicorn requests pydantic
```

### 3. Configure Environment Variables
Set your OBP Sandbox credentials (or edit the defaults in `main.py`):
```bash
export OBP_USERNAME="your_obp_username"
export OBP_PASSWORD="your_obp_password"
export OBP_CONSUMER_KEY="your_consumer_key"
export OBP_BANK_ID="gh.29.uk"
export OBP_ACCOUNT_ID="your_sandbox_account_id"
```

### 4. Run the Application
```bash
uvicorn main:app --reload --port 8000
```
Open **`http://localhost:8000`** in your browser.

---

## 🎬 Live Demo Scenarios (Jury Walkthrough)
The UI features a side-by-side **Merchant Checkout** and **Jury Risk X-Ray** panel with three one-click test scenarios:

1. **Loyal Buyer (`€4.50` Coffee at Bar Luce Milan):** Known merchant, Italian IP, veteran account tenure, human typing cadence → **Risk Score ~0 (`ALLOW FRICTIONLESS`)**.
2. **False-Positive Rescue (`€1,250.00` Lufthansa Flight from Germany):** Foreign IP + new airline merchant would normally trigger a decline, but veteran OBP account tenure and healthy balance headroom route it to **`STEP UP REQUIRED`**. Answering the contextual bank history prompt completes the OBP settlement.
3. **Account Takeover Attempt (`€1,420.00` Crypto Exchange from Foreign IP):** Bot-like paste telemetry (`<1s` checkout) + `>90%` balance depletion on a thin account → **Risk Score ~100 (`HARD BLOCK`)**.

---

## 🛠️ Built At
**Hack the Transaction — Milan Stripe Community** (5 December 2026)  
*Challenge Track: Catch fraud without blocking legitimate customers?*