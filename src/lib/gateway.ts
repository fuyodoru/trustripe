import { createHash, randomUUID } from 'node:crypto';
import type { ActorType, BankingContext, PaymentResult, Transaction } from '../types/index.ts';
import { checkoutSchema } from './schemas.ts';
import { priceCart } from './catalogue.ts';
import { verifyMandate, checkMandateStillActive } from './mandates.ts';
import { atomic, audit, byRequest, insertTransaction, recentAttempts, reconcileReservation, reserveMandate, transaction, updateTransaction } from './database.ts';
import { assessRisk } from './risk-engine.ts';
import { decide } from './decision-engine.ts';
import { getBankingContext } from './obp.ts';
import { paymentGateway, type PaymentGateway } from './payment-service.ts';
export interface VerifiedIdentity {customerId:string; humanSession:boolean;agentId?:string}
export interface GatewayDependencies {payments:PaymentGateway;banking:(customerId:string)=>Promise<{context:BankingContext|null;status:string}>}
const defaults:GatewayDependencies={payments:paymentGateway,banking:getBankingContext};
export async function checkout(input:unknown,identity:VerifiedIdentity,deps:GatewayDependencies=defaults):Promise<{transaction:Transaction;payment?:PaymentResult}>{
  const request=checkoutSchema.parse(input);const cart=priceCart(request.items);
  const hash=createHash('sha256').update(JSON.stringify(request)).digest('hex');
  const prior=byRequest(identity.customerId,request.requestId);
  if(prior){
    if(prior.requestHash!==hash)throw new Error('Idempotency key already used for a different request.');
    if(prior.paymentStatus==='execution_unknown')return execute(prior,deps.payments);
    const payment=prior.paymentIntentId?await deps.payments.retrieve(prior.paymentIntentId):undefined;
    if(payment)applyPayment(prior,payment);
    return {transaction:prior,payment};
  }
  let actorType:ActorType='unverified_actor';const violations:string[]=[];let mandateChecks:string[]=[];let mandateId:string|undefined;let minRemainingMinor=0;
  if(request.mandateToken || request.agentId || identity.agentId){
    if(!identity.agentId || identity.agentId!==request.agentId)violations.push('A verified credential for the bound agent is required.');
    if(!request.mandateToken)violations.push('Agent spending mandate is required.');
    else{
      const verified=await verifyMandate(request.mandateToken,identity.customerId,identity.agentId||'',cart);
      violations.push(...verified.violations);mandateChecks=verified.checks;mandateId=verified.claims?.jti;minRemainingMinor=verified.claims?.minRemainingMinor||0;
    }
    if(!violations.length)actorType='authorized_agent';
  }else if(identity.humanSession)actorType='human_session';
  else violations.push('No authenticated customer session or authorized agent credential.');
  const verifiedAgentId = identity.agentId === request.agentId ? identity.agentId : undefined;
  if (cart.subscription && !violations.length) violations.push('Recurring purchases are unavailable in this checkout.');
  const tx:Transaction={transactionId:randomUUID(),customerId:identity.customerId,requestId:request.requestId,requestHash:hash,cart,actorType,verifiedAgentId,authorityValid:!violations.length,authorityViolations:violations,risk:null,decision:'BLOCK',reasons:[],banking:null,bankingStatus:'Not requested: authorization first.',mandateId,mandateChecks,timeline:[],paymentMode:'not-created',createdAt:new Date().toISOString()};
  audit(tx,'Request received',`Server-priced ${cart.items.length} catalogue line(s).`);
  audit(tx,'Actor check',verifiedAgentId?'Signed agent credential verified.':actorType==='human_session'?'Server-established customer session verified.':'No verified credential for the submitted actor.');
  audit(tx,'Billing terms resolved',cart.billingInterval?'The server catalogue lists a monthly renewal.':'The server catalogue lists a one-time purchase.');
  if(!violations.length){
    const banking=await deps.banking(identity.customerId);tx.banking=banking.context;tx.bankingStatus=banking.status;
    audit(tx,'Banking context',banking.status);
    tx.risk=assessRisk(cart,actorType,banking.context,{...request.telemetry,recentAttempts:recentAttempts(identity.customerId)});
    const constraints:string[]=[];
    if(minRemainingMinor>0){
      if(!banking.context||banking.context.balanceMinor===null||banking.context.currency!==cart.currency)constraints.push('Cannot verify minimum remaining balance constraint.');
      else if(banking.context.balanceMinor-cart.amountMinor<minRemainingMinor)constraints.push('Minimum remaining account balance would be violated.');
    }
    tx.decision=decide(violations,tx.risk,constraints);
    tx.reasons=constraints.length?constraints:tx.decision==='ALLOW'?['Spending authority verified. Contextual risk is within the automatic payment threshold.']:tx.decision==='STEP_UP'?['Spending authority verified. Additional cardholder authentication is required before capture.']:['Contextual risk exceeds the payment threshold.'];
    if(actorType==='authorized_agent'&&tx.decision==='STEP_UP')tx.reasons.push('Agent paused. The customer must complete authentication and approve capture.');
    audit(tx,'Risk assessed',`Score ${tx.risk.score}/100 from ${tx.risk.factors.length} visible factors.`);
  }else tx.reasons=[...violations];
  let duplicate:Transaction|undefined;
  atomic(()=>{
    duplicate=byRequest(identity.customerId,request.requestId);if(duplicate)return;
    if(mandateId&&tx.decision!=='BLOCK'){
      try{reserveMandate(mandateId,tx.transactionId,cart.amountMinor);audit(tx,'Authority reserved','Budget and purchase count reserved atomically.');}
      catch(e){tx.authorityValid=false;tx.authorityViolations.push(e instanceof Error?e.message:'Unable to reserve mandate.');tx.decision='BLOCK';tx.reasons=[...tx.authorityViolations];}
    }
    tx.paymentStatus=tx.decision==='BLOCK'?'not_created':'executing';
    tx.captureMethod=tx.decision==='STEP_UP'?'manual':'automatic';
    audit(tx,'Gateway decision',`${tx.decision}: ${tx.reasons.join(' ')}`);insertTransaction(tx);
  });
  if(duplicate){if(duplicate.requestHash!==hash)throw new Error('Idempotency key conflict.');return {transaction:duplicate};}
  if(tx.decision==='BLOCK')return {transaction:tx};
  return execute(tx,deps.payments);
}
async function execute(tx:Transaction,payments:PaymentGateway){
  try{if(tx.mandateId)checkMandateStillActive(tx.mandateId,tx.customerId);const payment=await payments.create(tx);applyPayment(tx,payment);return {transaction:tx,payment};}
  catch{
    // Network failure can happen after Stripe accepts a payment. Keep the reservation;
    // retry with the same idempotency key or reconcile the original intent.
    tx.paymentStatus='execution_unknown';audit(tx,'Payment needs reconciliation','Stripe outcome unavailable. Retry the original request; spending authority stays reserved.');updateTransaction(tx);
    return {transaction:tx};
  }
}
export function applyPayment(tx:Transaction,payment:PaymentResult){
  tx.paymentIntentId=payment.id;tx.paymentStatus=payment.status;tx.paymentMode=payment.mode;
  audit(tx,payment.mode==='simulation'?'Payment simulation':'Stripe status',payment.mode==='simulation'?`${payment.status}; no Stripe API call and no PaymentIntent created.`:`${payment.id}: ${payment.status}${payment.offSession?' (off-session)':''}`);
  updateTransaction(tx);reconcileReservation(tx.transactionId,payment.status);
}
export function ownedTransaction(id:string,customerId:string){const tx=transaction(id);if(!tx||tx.customerId!==customerId)throw new Error('Transaction not found.');return tx;}
export async function paymentAction(id:string,customerId:string,action:'status'|'capture'|'cancel'|'simulate'|'retry',payments:PaymentGateway=paymentGateway){
  const tx=ownedTransaction(id,customerId);if(tx.decision==='BLOCK')throw new Error('Blocked transactions have no payment action.');
  if(action==='retry'){if(tx.paymentStatus!=='execution_unknown')throw new Error('Only an unresolved payment may be retried.');return execute(tx,payments);}
  if(action==='simulate'){
    if(tx.paymentMode!=='simulation'||tx.paymentStatus!=='simulated_awaiting_verification')throw new Error('Only an explicitly simulated pending checkout can be simulated.');
    if(tx.mandateId)checkMandateStillActive(tx.mandateId,customerId);
    const payment:PaymentResult={status:'simulated_succeeded',mode:'simulation'};applyPayment(tx,payment);return {transaction:tx,payment};
  }
  if(!tx.paymentIntentId){
    if(action==='cancel'&&tx.paymentMode==='simulation'){applyPayment(tx,{status:'simulated_canceled',mode:'simulation'});return {transaction:tx};}
    throw new Error('No Stripe PaymentIntent exists.');
  }
  let payment=await payments.retrieve(tx.paymentIntentId);
  if(action==='capture'){
    if(payment.status!=='requires_capture')throw new Error('Stripe payment must be authorized (requires_capture) before capture.');
    if(tx.mandateId)checkMandateStillActive(tx.mandateId,customerId);
    if(!tx.authorityValid||tx.captureMethod!=='manual')throw new Error('Capture is not authorized.');
    payment=await payments.capture(tx.paymentIntentId,tx.transactionId);
  }else if(action==='cancel'&&payment.status!=='canceled'){
    if(payment.status==='succeeded')throw new Error('Completed payments cannot be canceled.');
    payment=await payments.cancel(tx.paymentIntentId,tx.transactionId);
  }
  applyPayment(tx,payment);return {transaction:tx,payment};
}
