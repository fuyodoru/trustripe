import os
import requests
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

app = FastAPI(title="Contextual Step-Up Auth Engine")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# --- OBP SANDBOX CONFIG (Replace with your Sandbox credentials) ---
OBP_BASE_URL = "https://apisandbox.openbankproject.com"
OBP_USERNAME = os.getenv("OBP_USERNAME", "YOUR_OBP_USERNAME")
OBP_PASSWORD = os.getenv("OBP_PASSWORD", "YOUR_OBP_PASSWORD")
OBP_CONSUMER_KEY = os.getenv("OBP_CONSUMER_KEY", "YOUR_CONSUMER_KEY")
BANK_ID = os.getenv("OBP_BANK_ID", "gh.29.uk")
ACCOUNT_ID = os.getenv("OBP_ACCOUNT_ID", "8ca8a7e4-6d02-48e3-a029-0b2bf89de9f0")

class CheckoutRequest(BaseModel):
    persona: str  # "vip_traveler", "regular_coffee", "ato_attacker"
    merchant: str
    amount: float
    ip_country: str
    paste_detected: bool
    checkout_seconds: float
    step_up_passed: bool = False

def get_obp_token():
    if OBP_USERNAME == "YOUR_OBP_USERNAME":
        return None
    url = f"{OBP_BASE_URL}/my/logins/direct"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f'DirectLogin username="{OBP_USERNAME}",password="{OBP_PASSWORD}",consumer_key="{OBP_CONSUMER_KEY}"'
    }
    res = requests.post(url, headers=headers, timeout=5)
    return res.json().get("token") if res.status_code == 201 else None

def fetch_obp_context(token: str, persona: str):
    """Pulls live OBP balance & tx history, enriched with persona context for reliable demoing."""
    live_balance = None
    live_tx_count = 0

    if token:
        headers = {"Authorization": f"DirectLogin token={token}"}
        acc_res = requests.get(f"{OBP_BASE_URL}/obp/v5.1.0/my/banks/{BANK_ID}/accounts/{ACCOUNT_ID}/account", headers=headers)
        if acc_res.status_code == 200:
            live_balance = float(acc_res.json().get("balance", {}).get("amount", 5000))
        tx_res = requests.get(f"{OBP_BASE_URL}/obp/v5.1.0/my/banks/{BANK_ID}/accounts/{ACCOUNT_ID}/transactions", headers=headers)
        if tx_res.status_code == 200:
            live_tx_count = len(tx_res.json().get("transactions", []))

    # Fallback/Baseline profiles so all 3 demo scenarios work deterministically
    profiles = {
        "regular_coffee": {
            "balance": live_balance or 4250.00,
            "account_age_days": 840,
            "known_merchants": ["Bar Luce Milan", "Trenord", "Esselunga"],
            "avg_tx": 18.50,
            "home_country": "IT",
            "last_merchant": "Bar Luce Milan",
            "obp_connected": bool(token),
            "obp_tx_fetched": live_tx_count
        },
        "vip_traveler": {
            "balance": live_balance or 6800.00,
            "account_age_days": 920,
            "known_merchants": ["Bar Luce Milan", "Trenord", "Air France"],
            "avg_tx": 140.00,
            "home_country": "IT",
            "last_merchant": "Trenord",
            "obp_connected": bool(token),
            "obp_tx_fetched": live_tx_count
        },
        "ato_attacker": {
            "balance": live_balance or 1500.00,
            "account_age_days": 12,
            "known_merchants": ["Steam"],
            "avg_tx": 25.00,
            "home_country": "IT",
            "last_merchant": "Steam",
            "obp_connected": bool(token),
            "obp_tx_fetched": live_tx_count
        }
    }
    return profiles.get(persona, profiles["regular_coffee"])

def execute_obp_sandbox_transfer(token: str, amount: float, merchant: str):
    if not token:
        return {"status": "SIMULATED_SETTLED", "tx_id": "OBP-SANDBOX-MOCK-9921"}
    url = f"{OBP_BASE_URL}/obp/v5.1.0/banks/{BANK_ID}/accounts/{ACCOUNT_ID}/owner/transaction-request-types/SANDBOX_TAN/transaction-requests"
    headers = {"Authorization": f"DirectLogin token={token}", "Content-Type": "application/json"}
    payload = {
        "to": {"bank_id": BANK_ID, "account_id": ACCOUNT_ID},
        "value": {"currency": "EUR", "amount": str(amount)},
        "description": f"Contextual Checkout: {merchant}"
    }
    res = requests.post(url, json=payload, headers=headers)
    return {"status": "OBP_LIVE_SETTLED" if res.status_code in (200, 201) else "OBP_SANDBOX_ACK", "raw_code": res.status_code}

@app.post("/api/evaluate-checkout")
def evaluate_checkout(req: CheckoutRequest):
    token = get_obp_token()
    ctx = fetch_obp_context(token, req.persona)

    score = 0
    reasons = []

    # 1. OBP Balance Depletion Ratio
    depletion = req.amount / max(ctx["balance"], 1)
    if depletion > 0.75:
        score += 45
        reasons.append(f"High balance depletion ({depletion:.0%} of €{ctx['balance']:.2f})")
    elif depletion > 0.15:
        score += 15
        reasons.append(f"Moderate basket size ({depletion:.0%} of balance)")
    else:
        reasons.append(f"Healthy balance headroom (€{ctx['balance']:.2f} available)")

    # 2. OBP Merchant Familiarity
    if req.merchant not in ctx["known_merchants"]:
        score += 20
        reasons.append(f"First-time merchant: {req.merchant}")
    else:
        score -= 10
        reasons.append(f"Trusted OBP counterparty: {req.merchant}")

    # 3. Geolocation / IP Mismatch
    if req.ip_country != ctx["home_country"]:
        score += 20
        reasons.append(f"Foreign IP detected ({req.ip_country} vs home {ctx['home_country']})")

    # 4. Behavioral Session Telemetry
    if req.paste_detected or req.checkout_seconds < 2.0:
        score += 35
        reasons.append(f"Bot-like session telemetry ({req.checkout_seconds}s checkout, paste={req.paste_detected})")

    # 5. OBP Account Tenure Trust Bonus
    if ctx["account_age_days"] > 365:
        score -= 15
        reasons.append(f"Veteran OBP account ({ctx['account_age_days']} days tenure)")

    score = max(0, min(100, score))

    # --- 3-TIER DYNAMIC FRICTION DECISION ---
    if score <= 35:
        settlement = execute_obp_sandbox_transfer(token, req.amount, req.merchant)
        return {
            "decision": "ALLOW_FRICTIONLESS",
            "risk_score": score,
            "reasons": reasons,
            "obp_context": ctx,
            "settlement": settlement
        }
    elif score <= 75:
        if req.step_up_passed:
            settlement = execute_obp_sandbox_transfer(token, req.amount, req.merchant)
            return {
                "decision": "ALLOW_AFTER_STEP_UP",
                "risk_score": score,
                "reasons": reasons + ["Contextual OBP Step-Up Challenge Passed!"],
                "obp_context": ctx,
                "settlement": settlement
            }
        return {
            "decision": "STEP_UP_REQUIRED",
            "risk_score": score,
            "challenge_prompt": f"Quick check: Name the last merchant you paid via this bank account (Hint: {ctx['last_merchant']})",
            "expected_answer": ctx["last_merchant"],
            "reasons": reasons,
            "obp_context": ctx
        }
    else:
        return {
            "decision": "HARD_BLOCK",
            "risk_score": score,
            "reasons": reasons,
            "obp_context": ctx
        }

@app.get("/", response_class=HTMLResponse)
def serve_ui():
    with open("index.html", "r", encoding="utf-8") as f:
        return f.read()