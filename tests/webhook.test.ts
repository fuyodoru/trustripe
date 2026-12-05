import { beforeEach,expect,it,vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { POST } from '../src/app/api/stripe/webhook/route';
import { getStripe } from '../src/lib/stripe';
import { database,insertTransaction,transaction } from '../src/lib/database';
import { priceCart } from '../src/lib/catalogue';
import type { Transaction } from '../src/types';
const secret='whsec_unit_test_only';
function tx():Transaction {return {transactionId:randomUUID(),requestId:randomUUID(),requestHash:'hash',customerId:'webhook_test',cart:priceCart([{productId:'coffee',quantity:1}]),actorType:'human_session',authorityValid:true,authorityViolations:[],risk:{score:10,factors:[]},decision:'ALLOW',reasons:[],banking:null,bankingStatus:'fixture',mandateChecks:[],timeline:[],paymentMode:'stripe-test',paymentIntentId:'pi_owned',createdAt:new Date().toISOString()};}
function event(t:Transaction,id='evt_test'){return {id,type:'payment_intent.succeeded',livemode:false,data:{object:{id:'pi_owned',metadata:{trustrail_transaction_id:t.transactionId}}}};}
function req(data:unknown,valid=true){const payload=JSON.stringify(data);return new Request('http://127.0.0.1:3000/api/stripe/webhook',{method:'POST',body:payload,headers:{'stripe-signature':valid?Stripe.webhooks.generateTestHeaderString({payload,secret}):'invalid'}});}
beforeEach(()=>{vi.restoreAllMocks();process.env.STRIPE_SECRET_KEY='sk_test_webhook_unit';process.env.STRIPE_WEBHOOK_SECRET=secret;database().exec('DELETE FROM audit; DELETE FROM transactions; DELETE FROM webhook_events');});
it('rejects invalid webhook signatures',async()=>expect((await POST(req({},false))).status).toBe(400));
it('rejects live-mode webhook events',async()=>{const t=tx();expect((await POST(req({...event(t),livemode:true}))).status).toBe(400);});
it('retrieves actual current status and deduplicates events',async()=>{const t=tx();insertTransaction(t);const retrieve=vi.spyOn(getStripe().paymentIntents,'retrieve').mockResolvedValue({id:'pi_owned',status:'succeeded',amount:450,currency:'eur',livemode:false} as Stripe.Response<Stripe.PaymentIntent>);expect((await POST(req(event(t)))).status).toBe(200);expect(transaction(t.transactionId)?.paymentStatus).toBe('succeeded');expect((await POST(req(event(t)))).status).toBe(200);expect(retrieve).toHaveBeenCalledTimes(1);});
it('rejects an intent that does not match the transaction binding',async()=>{const t=tx();insertTransaction(t);const e=event(t);e.data.object.id='pi_intruder';expect((await POST(req(e))).status).toBe(400);expect(transaction(t.transactionId)?.paymentStatus).toBeUndefined();});
it('rejects payment amount mismatches during reconciliation',async()=>{const t=tx();insertTransaction(t);vi.spyOn(getStripe().paymentIntents,'retrieve').mockResolvedValue({id:'pi_owned',status:'succeeded',amount:1,currency:'eur',livemode:false} as Stripe.Response<Stripe.PaymentIntent>);expect((await POST(req(event(t)))).status).toBe(400);});
