'use client';
import { useMemo, useState } from 'react';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
function Form({setup,onDone}:{setup:boolean;onDone:()=>Promise<void>}){
  const stripe=useStripe();const elements=useElements();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  async function submit(e:React.FormEvent){e.preventDefault();if(!stripe||!elements)return;setBusy(true);setError('');
    try{const response=setup?await stripe.confirmSetup({elements,confirmParams:{return_url:window.location.href},redirect:'if_required'}):await stripe.confirmPayment({elements,confirmParams:{return_url:window.location.href},redirect:'if_required'});if(response.error)setError(response.error.message||'Cardholder verification failed.');else await onDone();}catch{setError('Unable to complete payment. Refresh its status before retrying.');}finally{setBusy(false);}}
  return <form onSubmit={submit} className="stripe-form"><PaymentElement/><p className="small muted">Stripe test mode only. Use 4242 4242 4242 4242 for standard payments, or 4000 0000 0000 3220 to test 3D Secure. Any future expiry, any CVC.</p>{error&&<p role="alert" className="error-text">{error}</p>}<button className="button primary" disabled={!stripe||busy}>{busy?'Waiting for Stripe…':setup?'Save test payment method':'Authenticate & confirm with Stripe'}</button></form>;
}
export function StripeForm({publishableKey,clientSecret,setup=false,onDone}:{publishableKey:string;clientSecret:string;setup?:boolean;onDone:()=>Promise<void>}){
  const stripe=useMemo(()=>loadStripe(publishableKey),[publishableKey]);
  return <Elements stripe={stripe} options={{clientSecret,appearance:{theme:'stripe',variables:{colorPrimary:'#4f46e5',borderRadius:'8px',fontFamily:'Arial, sans-serif'}}}}><Form setup={setup} onDone={onDone}/></Elements>;
}
