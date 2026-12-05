import { getStripe } from '@/lib/stripe';
import { transaction,database } from '@/lib/database';
import { applyPayment } from '@/lib/gateway';
import { json } from '@/lib/http';
export const runtime='nodejs';
export async function POST(req:Request){
  const signature=req.headers.get('stripe-signature');if(!signature||!process.env.STRIPE_WEBHOOK_SECRET)return json({error:'Webhook signature configuration required.'},400);
  let event;
  try{event=getStripe().webhooks.constructEvent(await req.text(),signature,process.env.STRIPE_WEBHOOK_SECRET);}catch{return json({error:'Invalid webhook signature.'},400);}
  if(event.livemode)return json({error:'Live events are rejected.'},400);
  if(database().prepare('SELECT id FROM webhook_events WHERE id=?').get(event.id))return json({received:true,duplicate:true});
  try{
    if(event.type.startsWith('payment_intent.')){
      const object=event.data.object as {id:string;metadata?:Record<string,string>};const tx=object.metadata?.trustrail_transaction_id?transaction(object.metadata.trustrail_transaction_id):undefined;
      if(tx){
        if(tx.paymentIntentId&&tx.paymentIntentId!==object.id)return json({error:'Payment binding mismatch.'},400);
        // Retrieve current state to tolerate out-of-order webhooks.
        const pi=await getStripe().paymentIntents.retrieve(object.id);
        if(pi.amount!==tx.cart.amountMinor||pi.currency!==tx.cart.currency.toLowerCase()||pi.livemode)return json({error:'Payment properties mismatch.'},400);
        applyPayment(tx,{id:pi.id,status:pi.status,mode:'stripe-test'});
      }
    }
    database().prepare('INSERT OR IGNORE INTO webhook_events (id,at) VALUES (?,?)').run(event.id,new Date().toISOString());return json({received:true});
  }catch{return json({error:'Webhook reconciliation failed; retry required.'},500);}
}
