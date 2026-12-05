import { beforeEach,describe,expect,it,vi } from 'vitest';
import { SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';
import { issueMandate,verifyMandate } from '../src/lib/mandates';
import { database,revokeMandate,getMandate,saveMandate,listTransactions,atomic,reserveMandate,reconcileReservation } from '../src/lib/database';
import { signingSecret } from '../src/lib/config';
import { priceCart } from '../src/lib/catalogue';
import { assessRisk,routeRisk } from '../src/lib/risk-engine';
import { checkout,paymentAction,type GatewayDependencies } from '../src/lib/gateway';
import { fixtureContext } from '../src/lib/obp';
const customer='customer_test';const agent='shopping_agent_001';
const approval={approved:true as const,agentId:agent,maxTransactionMinor:6000,maxTotalMinor:6000,currency:'EUR' as const,allowedCategories:['groceries' as const],allowedMerchantIds:['market_001' as const],allowSubscriptions:false,maxPurchases:2,expiresInMinutes:60,minRemainingMinor:0};
const cart=()=>priceCart([{productId:'grocery-box',quantity:1}]);
function deps():GatewayDependencies{return {banking:vi.fn(async()=>({context:fixtureContext(),status:'Explicit test fixture.'})),payments:{create:vi.fn(async()=>({id:'pi_test_001',status:'succeeded',mode:'stripe-test' as const})),retrieve:vi.fn(async()=>({id:'pi_test_001',status:'succeeded',mode:'stripe-test' as const})),capture:vi.fn(async()=>({id:'pi_test_001',status:'succeeded',mode:'stripe-test' as const})),cancel:vi.fn(async()=>({id:'pi_test_001',status:'canceled',mode:'stripe-test' as const}))}};}
const request=(productId='grocery-box',extra:Record<string,unknown>={})=>({requestId:randomUUID(),items:[{productId,quantity:1}],...extra});
beforeEach(()=>{database().exec('DELETE FROM audit; DELETE FROM transactions; DELETE FROM reservations; DELETE FROM mandates; DELETE FROM customers;');});
describe('signed spending mandates',()=>{
  it('verifies a valid mandate signature and constraints',async()=>{const {token}=await issueMandate(customer,approval);expect((await verifyMandate(token,customer,agent,cart())).violations).toEqual([]);});
  it('rejects invalid signatures',async()=>{const {token}=await issueMandate(customer,approval);const [header,payload]=token.split('.');expect((await verifyMandate(`${header}.${payload}.invalid`,customer,agent,cart())).violations.join()).toMatch(/signature/);});
  it('rejects an expired signed mandate',async()=>{const {claims}=await issueMandate(customer,approval);const expired={...claims,jti:randomUUID(),exp:Math.floor(Date.now()/1000)-10};const token=await new SignJWT({...expired}).setProtectedHeader({alg:'HS256'}).sign(signingSecret('mandate'));saveMandate(expired,token);expect((await verifyMandate(token,customer,agent,cart())).violations.join()).toMatch(/expired/);});
  it('rejects wrong issuer/audience even with a valid signature',async()=>{const {claims}=await issueMandate(customer,approval);const token=await new SignJWT({...claims,iss:'attacker',aud:'elsewhere'}).setProtectedHeader({alg:'HS256'}).sign(signingSecret('mandate'));expect((await verifyMandate(token,customer,agent,cart())).violations.length).toBeGreaterThan(0);});
  it('rejects revoked authority',async()=>{const {token,claims}=await issueMandate(customer,approval);revokeMandate(claims.jti,customer);expect((await verifyMandate(token,customer,agent,cart())).violations.join()).toMatch(/revoked/);});
  it.each([['wrong_customer',agent,'customer'],[customer,'wrong_agent','agent']])('rejects incorrect binding %s / %s',async(c,a,reason)=>{const {token}=await issueMandate(customer,approval);expect((await verifyMandate(token,c,a,cart())).violations.join()).toContain(`another ${reason}`);});
  it('rejects amount above per-transaction and total limits',async()=>{const {token}=await issueMandate(customer,approval);const v=await verifyMandate(token,customer,agent,priceCart([{productId:'premium-box',quantity:1}]));expect(v.violations.join()).toMatch(/Per-transaction limit exceeded/);expect(v.violations.join()).toMatch(/Cumulative/);});
  it.each([['currency',{currency:'USD'},'Currency'],['merchant',{merchantId:'other'},'Merchant'],['category',{category:'crypto'},'Category'],['subscription',{subscription:true},'Subscriptions']])('rejects %s violations',async(_name,patch,message)=>{const {token}=await issueMandate(customer,approval);expect((await verifyMandate(token,customer,agent,{...cart(),...patch})).violations.join()).toContain(message);});
  it('enforces cumulative budget including outstanding reservations',async()=>{const {token,claims}=await issueMandate(customer,approval);atomic(()=>reserveMandate(claims.jti,randomUUID(),4500));expect((await verifyMandate(token,customer,agent,cart())).violations.join()).toMatch(/Cumulative/);});
  it('enforces purchase count independently of remaining budget',async()=>{const {token,claims}=await issueMandate(customer,{...approval,maxTotalMinor:20000,maxPurchases:1});const id=randomUUID();atomic(()=>reserveMandate(claims.jti,id,4500));reconcileReservation(id,'succeeded');expect((await verifyMandate(token,customer,agent,cart())).violations.join()).toMatch(/Maximum purchases/);});
  it('reconciliation is idempotent and releases canceled authority',async()=>{const {claims}=await issueMandate(customer,approval);const id=randomUUID();atomic(()=>reserveMandate(claims.jti,id,4500));reconcileReservation(id,'canceled');reconcileReservation(id,'canceled');expect(getMandate(claims.jti)).toMatchObject({spentMinor:0,reservedMinor:0,purchases:0,reservedPurchases:0});});
});
describe('deterministic contextual risk',()=>{
  it('allows established low-value human payments',()=>{expect(assessRisk(priceCart([{productId:'coffee',quantity:1}]),'human_session',fixtureContext()).score).toBe(10);});
  it('routes an unusual legitimate travel payment to step-up',()=>{const r=assessRisk(priceCart([{productId:'hotel',quantity:1}]),'human_session',fixtureContext());expect(r.score).toBe(60);expect(routeRisk(r.score)).toBe('STEP_UP');});
  it('does not penalize authorized automation',()=>{const r=assessRisk(cart(),'authorized_agent',fixtureContext(),{automated:true});expect(r.factors.some(f=>f.code==='AUTOMATION')).toBe(false);expect(r.score).toBe(10);});
  it('routes missing financial context conservatively',()=>{const r=assessRisk(cart(),'human_session',null);expect(r.factors.some(f=>f.code==='MISSING_CONTEXT')).toBe(true);expect(routeRisk(r.score)).toBe('STEP_UP');});
  it('does not auto-trust known merchants when banking context is currency-incompatible',()=>{const r=assessRisk(cart(),'human_session',{...fixtureContext(),currency:'USD'});expect(routeRisk(r.score)).toBe('STEP_UP');expect(r.factors.some(f=>f.code==='KNOWN_MERCHANT')).toBe(false);});
  it('blocks sufficiently high combined risk without country-based rules',()=>{const r=assessRisk(priceCart([{productId:'hotel',quantity:1}]),'unverified_actor',fixtureContext(),{automated:true,recentAttempts:8,locationAnomaly:true});expect(r.score).toBe(100);expect(routeRisk(r.score)).toBe('BLOCK');});
  it('separates headroom warnings from fraud scoring',()=>{const ctx={...fixtureContext(),balanceMinor:4600};const r=assessRisk(cart(),'authorized_agent',ctx,{automated:true});expect(r.financialWarning).toMatch(/80%/);expect(r.score).toBe(10);});
  it.each([[35,'ALLOW'],[36,'STEP_UP'],[75,'STEP_UP'],[76,'BLOCK']] as const)('uses exact boundary %d', (score,expected)=>expect(routeRisk(score)).toBe(expected));
});
describe('transcription checkout',()=>{
  const creditApproval = {...approval,maxTransactionMinor:1200,maxTotalMinor:1200,
    allowedCategories:['transcription'],allowedMerchantIds:['transcript_001'],maxPurchases:1};
  const identity = {customerId:customer,humanSession:false,agentId:agent};

  it('blocks the monthly offer and pays the one-time offer with the same verified agent and mandate',async()=>{
    const {token,claims} = await issueMandate(customer,creditApproval);
    const credentials = {mandateToken:token,agentId:agent};
    const d = deps();
    const forgedBillingTerms = {...request('credit-membership',credentials),subscription:false};
    await expect(checkout(forgedBillingTerms,identity,d)).rejects.toThrow();
    const {transaction:blocked} = await checkout(request('credit-membership',credentials),identity,d);
    expect(blocked).toMatchObject({
      decision:'BLOCK',verifiedAgentId:agent,authorityValid:false,paymentStatus:'not_created',
      cart:{amountMinor:1200,merchantId:'transcript_001',subscription:true,billingInterval:'month'},
      authorityViolations:['Subscriptions are not authorized.'],
    });
    expect(blocked.mandateChecks).toContain('FAIL · Billing terms permitted by mandate');
    expect(blocked.paymentIntentId).toBeUndefined();
    expect(d.banking).not.toHaveBeenCalled();
    expect(d.payments.create).not.toHaveBeenCalled();
    expect(getMandate(claims.jti)).toMatchObject({spentMinor:0,reservedMinor:0,purchases:0});

    const {transaction:allowed} = await checkout(request('credit-pack',credentials),identity,d);
    expect(allowed).toMatchObject({
      decision:'ALLOW',verifiedAgentId:agent,authorityValid:true,
      cart:{amountMinor:1200,merchantId:'transcript_001',subscription:false},
      paymentStatus:'succeeded',
    });
    expect(allowed.mandateChecks).toContain('PASS · Billing terms permitted by mandate');
    expect(d.payments.create).toHaveBeenCalledTimes(1);
    expect(getMandate(claims.jti)).toMatchObject({spentMinor:1200,reservedMinor:0,purchases:1});
  });

  it('never sends a recurring offer to the one-time payment path, even if a mandate permits it',async()=>{
    const {token} = await issueMandate(customer,{...creditApproval,allowSubscriptions:true});
    const d = deps();
    const {transaction} = await checkout(request('credit-membership',{mandateToken:token,agentId:agent}),identity,d);
    expect(transaction).toMatchObject({decision:'BLOCK',authorityViolations:['Recurring purchases are unavailable in this checkout.']});
    expect(d.payments.create).not.toHaveBeenCalled();
  });
});
describe('gateway integration and concurrency',()=>{
  it('uses server-priced products and rejects client amount injection',async()=>{const d=deps();await expect(checkout({...request('coffee'),amountMinor:1},{customerId:customer,humanSession:true},d)).rejects.toThrow();expect(d.payments.create).not.toHaveBeenCalled();});
  it('blocks mandate violations before banking or Stripe calls',async()=>{const {token}=await issueMandate(customer,approval);const d=deps();const {transaction}=await checkout(request('premium-box',{mandateToken:token,agentId:agent}),{customerId:customer,humanSession:false,agentId:agent},d);expect(transaction.decision).toBe('BLOCK');expect(transaction.paymentIntentId).toBeUndefined();expect(d.banking).not.toHaveBeenCalled();expect(d.payments.create).not.toHaveBeenCalled();});
  it('blocks unverified actor claims even with a valid spending JWT',async()=>{const {token}=await issueMandate(customer,approval);const d=deps();const r=await checkout(request('grocery-box',{mandateToken:token,agentId:agent}),{customerId:customer,humanSession:true},d);expect(r.transaction.decision).toBe('BLOCK');expect(d.payments.create).not.toHaveBeenCalled();});
  it('ignores client actor types by rejecting unknown fields',async()=>{await expect(checkout(request('coffee',{actorType:'authorized_agent'}),{customerId:customer,humanSession:true},deps())).rejects.toThrow();});
  it('captures real outcome and accounts for mandate usage once',async()=>{const {token,claims}=await issueMandate(customer,approval);const d=deps();const input=request('grocery-box',{mandateToken:token,agentId:agent});const identity={customerId:customer,humanSession:false,agentId:agent};const first=await checkout(input,identity,d);await checkout(input,identity,d);expect(first.transaction.decision).toBe('ALLOW');expect(d.payments.create).toHaveBeenCalledTimes(1);expect(getMandate(claims.jti)).toMatchObject({spentMinor:4500,reservedMinor:0,purchases:1});});
  it('prevents concurrent purchases exceeding budget',async()=>{const {token,claims}=await issueMandate(customer,approval);const d=deps();const identity={customerId:customer,humanSession:false,agentId:agent};const [a,b]=await Promise.all([checkout(request('grocery-box',{mandateToken:token,agentId:agent}),identity,d),checkout(request('grocery-box',{mandateToken:token,agentId:agent}),identity,d)]);expect([a.transaction.decision,b.transaction.decision].sort()).toEqual(['ALLOW','BLOCK']);expect(d.payments.create).toHaveBeenCalledTimes(1);expect(getMandate(claims.jti)?.spentMinor).toBe(4500);});
  it('deduplicates concurrent retries with the same request key',async()=>{const d=deps();const input=request('coffee');const identity={customerId:customer,humanSession:true};const r=await Promise.all([checkout(input,identity,d),checkout(input,identity,d)]);expect(r[0].transaction.transactionId).toBe(r[1].transaction.transactionId);expect(d.payments.create).toHaveBeenCalledTimes(1);expect(listTransactions(customer)).toHaveLength(1);});
  it('rejects changed payloads under the same idempotency key',async()=>{const d=deps();const input=request('coffee');await checkout(input,{customerId:customer,humanSession:true},d);await expect(checkout({...input,items:[{productId:'hotel',quantity:1}]},{customerId:customer,humanSession:true},d)).rejects.toThrow(/different request/);});
  it('retains a reservation after an ambiguous Stripe failure',async()=>{const {token,claims}=await issueMandate(customer,approval);const d=deps();vi.mocked(d.payments.create).mockRejectedValueOnce(new Error('timeout'));const input=request('grocery-box',{mandateToken:token,agentId:agent});const identity={customerId:customer,humanSession:false,agentId:agent};expect((await checkout(input,identity,d)).transaction.paymentStatus).toBe('execution_unknown');expect(getMandate(claims.jti)?.reservedMinor).toBe(4500);await checkout(input,identity,d);expect(getMandate(claims.jti)).toMatchObject({spentMinor:4500,reservedMinor:0});});
  it('refuses to execute an ambiguous retry after revocation',async()=>{const {token,claims}=await issueMandate(customer,approval);const d=deps();vi.mocked(d.payments.create).mockRejectedValueOnce(new Error('timeout'));const input=request('grocery-box',{mandateToken:token,agentId:agent});const identity={customerId:customer,humanSession:false,agentId:agent};const first=await checkout(input,identity,d);revokeMandate(claims.jti,customer);await paymentAction(first.transaction.transactionId,customer,'retry',d.payments);expect(d.payments.create).toHaveBeenCalledTimes(1);expect(getMandate(claims.jti)?.reservedMinor).toBe(4500);});
  it('enforces the independent minimum balance constraint',async()=>{const {token}=await issueMandate(customer,{...approval,minRemainingMinor:424000});const d=deps();const r=await checkout(request('grocery-box',{mandateToken:token,agentId:agent}),{customerId:customer,humanSession:false,agentId:agent},d);expect(r.transaction.decision).toBe('BLOCK');expect(r.transaction.reasons.join()).toMatch(/remaining account balance/);expect(d.payments.create).not.toHaveBeenCalled();});
  it('requires an authorized Stripe hold before capture',async()=>{const d=deps();vi.mocked(d.payments.create).mockResolvedValueOnce({id:'pi_test_001',status:'requires_action',mode:'stripe-test'});vi.mocked(d.payments.retrieve).mockResolvedValue({id:'pi_test_001',status:'requires_action',mode:'stripe-test'});const r=await checkout(request('hotel'),{customerId:customer,humanSession:true},d);expect(r.transaction.decision).toBe('STEP_UP');await expect(paymentAction(r.transaction.transactionId,customer,'capture',d.payments)).rejects.toThrow(/requires_capture/);expect(d.payments.capture).not.toHaveBeenCalled();});
  it('captures after Stripe authorization and verifies transaction ownership',async()=>{const d=deps();vi.mocked(d.payments.create).mockResolvedValueOnce({id:'pi_test_001',status:'requires_capture',mode:'stripe-test'});vi.mocked(d.payments.retrieve).mockResolvedValue({id:'pi_test_001',status:'requires_capture',mode:'stripe-test'});const r=await checkout(request('hotel'),{customerId:customer,humanSession:true},d);await expect(paymentAction(r.transaction.transactionId,'intruder','capture',d.payments)).rejects.toThrow(/not found/);const captured=await paymentAction(r.transaction.transactionId,customer,'capture',d.payments);expect(captured.transaction.paymentStatus).toBe('succeeded');expect(d.payments.capture).toHaveBeenCalledTimes(1);});
  it('cancels a pending intent and releases the reservation',async()=>{const {token,claims}=await issueMandate(customer,approval);const d=deps();vi.mocked(d.payments.create).mockResolvedValueOnce({id:'pi_test_001',status:'requires_action',mode:'stripe-test'});vi.mocked(d.payments.retrieve).mockResolvedValue({id:'pi_test_001',status:'requires_action',mode:'stripe-test'});const r=await checkout(request('grocery-box',{mandateToken:token,agentId:agent}),{customerId:customer,humanSession:false,agentId:agent},d);await paymentAction(r.transaction.transactionId,customer,'cancel',d.payments);expect(getMandate(claims.jti)).toMatchObject({reservedMinor:0,spentMinor:0});});
  it('revocation prevents subsequent capture',async()=>{const {token,claims}=await issueMandate(customer,approval);const d=deps();d.banking=async()=>({context:null,status:'Unavailable'});vi.mocked(d.payments.create).mockResolvedValueOnce({id:'pi_test_001',status:'requires_capture',mode:'stripe-test'});vi.mocked(d.payments.retrieve).mockResolvedValue({id:'pi_test_001',status:'requires_capture',mode:'stripe-test'});const r=await checkout(request('grocery-box',{mandateToken:token,agentId:agent}),{customerId:customer,humanSession:false,agentId:agent},d);revokeMandate(claims.jti,customer);await expect(paymentAction(r.transaction.transactionId,customer,'capture',d.payments)).rejects.toThrow(/no longer active/);expect(d.payments.capture).not.toHaveBeenCalled();});
});
