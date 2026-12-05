import type { PaymentResult, Transaction } from '../types/index.ts';
import { demoMode, stripeConfigured } from './config.ts';
import { getStripe } from './stripe.ts';
import { customerRecord,storeCustomer,storePaymentMethod,storeSetup } from './database.ts';
export interface PaymentGateway {create(tx:Transaction):Promise<PaymentResult>;retrieve(id:string):Promise<PaymentResult>;capture(id:string,key:string):Promise<PaymentResult>;cancel(id:string,key:string):Promise<PaymentResult>}
export const paymentGateway:PaymentGateway={
  async create(tx){
    if (tx.cart.subscription) throw new Error('Recurring offers cannot use the one-time payment adapter.');
    if(!stripeConfigured()){
      if(!demoMode())throw new Error('Stripe credentials required.');
      return {status:tx.decision==='STEP_UP'?'simulated_awaiting_verification':'simulated_succeeded',mode:'simulation'};
    }
    const stripe=getStripe();const saved=customerRecord(tx.customerId);
    const offSession=tx.actorType==='authorized_agent'&&Boolean(saved?.payment_method_id)&&Boolean(saved?.consent_at);
    try{
      const pi=await stripe.paymentIntents.create({amount:tx.cart.amountMinor,currency:tx.cart.currency.toLowerCase(),capture_method:tx.decision==='STEP_UP'?'manual':'automatic',payment_method_types:['card'],payment_method_options:{card:{request_three_d_secure:tx.decision==='STEP_UP'?'challenge':'automatic'}},metadata:{trustrail_transaction_id:tx.transactionId,actor_type:tx.actorType,risk_tier:tx.decision,decision_version:'1',...(tx.mandateId?{mandate_id:tx.mandateId}:{})},...(offSession?{customer:String(saved!.stripe_id),payment_method:String(saved!.payment_method_id),off_session:true,confirm:true}:{})},{idempotencyKey:`trustrail:create:${tx.transactionId}`});
      return {id:pi.id,status:pi.status,clientSecret:pi.client_secret||undefined,mode:'stripe-test',offSession};
    }catch(e){
      const error=e as {code?:string;type?:string;payment_intent?:{id:string;status:string;client_secret?:string}};
      // Preserve Stripe's actual state, including requires_payment_method on off-session
      // authentication errors. The customer resumes through Stripe.js; never fake success.
      if(error.payment_intent)return {id:error.payment_intent.id,status:error.payment_intent.status,clientSecret:error.payment_intent.client_secret,mode:'stripe-test',offSession};
      if(error.type==='StripeCardError')return {status:'failed',mode:'stripe-test',offSession};
      throw e;
    }
  },
  async retrieve(id){const p=await getStripe().paymentIntents.retrieve(id);return {id:p.id,status:p.status,clientSecret:p.client_secret||undefined,mode:'stripe-test'};},
  async capture(id,key){const p=await getStripe().paymentIntents.capture(id,{}, {idempotencyKey:`trustrail:capture:${key}`});return {id:p.id,status:p.status,mode:'stripe-test'};},
  async cancel(id,key){const p=await getStripe().paymentIntents.cancel(id,{}, {idempotencyKey:`trustrail:cancel:${key}`});return {id:p.id,status:p.status,mode:'stripe-test'};},
};
export async function setupPayment(customerId:string){
  const stripe=getStripe();let r=customerRecord(customerId);
  if(!r?.stripe_id){const c=await stripe.customers.create({metadata:{trustrail_customer_id:customerId}},{idempotencyKey:`trustrail:customer:${customerId}`});storeCustomer(customerId,c.id);r=customerRecord(customerId);}
  const setup=await stripe.setupIntents.create({customer:String(r!.stripe_id),usage:'off_session',payment_method_types:['card']});storeSetup(customerId,setup.id);
  return {clientSecret:setup.client_secret,setupIntentId:setup.id};
}
export async function finalizeSetup(customerId:string){
  const r=customerRecord(customerId);if(!r?.setup_intent_id||!r.stripe_id)throw new Error('No payment setup found.');
  const setup=await getStripe().setupIntents.retrieve(String(r.setup_intent_id));
  if(setup.status!=='succeeded'||setup.customer!==r.stripe_id||typeof setup.payment_method!=='string')throw new Error('Payment setup is incomplete.');
  storePaymentMethod(customerId,setup.payment_method);return {saved:true};
}
