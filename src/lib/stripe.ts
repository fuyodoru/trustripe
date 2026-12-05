import Stripe from 'stripe';
import { stripeConfigured } from './config.ts';
let stripe:Stripe|undefined;
export function getStripe(){if(!stripeConfigured())throw new Error('Stripe test credentials are missing.');return stripe??=new Stripe(process.env.STRIPE_SECRET_KEY!,{maxNetworkRetries:2,timeout:15000});}
