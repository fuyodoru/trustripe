import { SignJWT, jwtVerify } from 'jose';
import { randomUUID } from 'node:crypto';
import { signingSecret } from './config.ts';
import { getMandate, saveMandate } from './database.ts';
import type { Cart, MandateClaims } from '../types/index.ts';
import { mandateSchema } from './schemas.ts';
export async function issueMandate(customerId:string,input:unknown){
  const v=mandateSchema.parse(input);const now=Math.floor(Date.now()/1000);
  const claims:MandateClaims={iss:'trustrail',sub:customerId,aud:'trustrail-payment-gateway',jti:randomUUID(),iat:now,exp:now+v.expiresInMinutes*60,agentId:v.agentId,maxTransactionMinor:v.maxTransactionMinor,maxTotalMinor:v.maxTotalMinor,currency:v.currency,allowedCategories:v.allowedCategories,allowedMerchantIds:v.allowedMerchantIds,allowSubscriptions:v.allowSubscriptions,maxPurchases:v.maxPurchases,minRemainingMinor:v.minRemainingMinor};
  const token=await new SignJWT({...claims}).setProtectedHeader({alg:'HS256',typ:'JWT'}).sign(signingSecret('mandate'));
  saveMandate(claims,token);return {claims,token};
}
export async function verifyMandate(token:string,customerId:string,agentId:string,cart:Cart):Promise<{claims?:MandateClaims;violations:string[];checks:string[]}>{
  try {
    const {payload}=await jwtVerify(token,signingSecret('mandate'),{algorithms:['HS256'],issuer:'trustrail',audience:'trustrail-payment-gateway',requiredClaims:['sub','jti','iat','exp']});
    const claims=payload as unknown as MandateClaims;const r=getMandate(claims.jti);
    const violations:string[]=[];
    if(!r || r.token!==token)violations.push('Mandate is not registered.');
    if(r?.revoked)violations.push('Mandate has been revoked.');
    if(claims.sub!==customerId)violations.push('Mandate belongs to another customer.');
    if(claims.agentId!==agentId)violations.push('Mandate belongs to another agent.');
    if(cart.amountMinor>claims.maxTransactionMinor)violations.push(`Per-transaction limit exceeded: €${(cart.amountMinor/100).toFixed(2)} requested; €${(claims.maxTransactionMinor/100).toFixed(2)} authorized.`);
    if(r && r.spentMinor+r.reservedMinor+cart.amountMinor>claims.maxTotalMinor)violations.push('Cumulative spending limit exceeded.');
    if(r && r.purchases+r.reservedPurchases>=claims.maxPurchases)violations.push('Maximum purchases reached.');
    if(cart.currency!==claims.currency)violations.push('Currency does not match mandate.');
    if(!claims.allowedMerchantIds.includes(cart.merchantId))violations.push('Merchant is not authorized.');
    if(!claims.allowedCategories.includes(cart.category))violations.push('Category is not authorized.');
    if(cart.subscription&&!claims.allowSubscriptions)violations.push('Subscriptions are not authorized.');
    const checks=[
      {label:'HS256 signature, issuer & audience',failed:false},
      {label:'Expiration & registry',failed:!r||r.token!==token},
      {label:'Customer & agent binding',failed:claims.sub!==customerId||claims.agentId!==agentId},
      {label:'Per-purchase & cumulative budget',failed:violations.some(v=>/Per-transaction|Cumulative/.test(v))},
      {label:'Merchant, category & currency',failed:violations.some(v=>/Merchant|Category|Currency/.test(v))},
      {label:'Billing terms permitted by mandate',failed:cart.subscription&&!claims.allowSubscriptions},
      {label:'Purchase count & revocation',failed:violations.some(v=>/Maximum purchases|revoked/.test(v))},
    ].map(c=>`${c.failed?'FAIL':'PASS'} · ${c.label}`);
    return {claims,violations,checks};
  }catch(e){return {violations:[e instanceof Error && e.name==='JWTExpired'?'Mandate has expired.':'Invalid mandate signature or claims.'],checks:[]};}
}
export function checkMandateStillActive(id:string,customerId:string){const r=getMandate(id);if(!r||r.customerId!==customerId||r.revoked||r.claims.exp<=Date.now()/1000)throw new Error('Spending authorization is no longer active.');return r;}
