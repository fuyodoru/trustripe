import { randomUUID } from 'node:crypto';
import { getStripe } from '../src/lib/stripe.ts';
try{
  const intent=await getStripe().paymentIntents.create({amount:450,currency:'eur',payment_method:'pm_card_visa',payment_method_types:['card'],confirm:true,description:'TrustRail test-mode integration verification',metadata:{purpose:'trustrail-smoke-test'}},{idempotencyKey:`trustrail:verification:${randomUUID()}`});
  console.log(JSON.stringify({id:intent.id,status:intent.status,livemode:intent.livemode,amount:intent.amount,currency:intent.currency},null,2));
  if(intent.livemode||intent.status!=='succeeded')process.exitCode=1;
}catch(e){console.error(e instanceof Error?e.message:'Stripe verification failed.');process.exitCode=1;}
