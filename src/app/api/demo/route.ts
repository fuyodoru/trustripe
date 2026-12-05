import { requireSession,checkOrigin,verifyAgentCredential } from '@/lib/session';
import { json,failure,readJson } from '@/lib/http';
import { listTransactions,listMandates,customerRecord } from '@/lib/database';
import { stripeConfigured,demoMode } from '@/lib/config';
import { getBankingContext } from '@/lib/obp';
import { checkout,paymentAction } from '@/lib/gateway';
import { scenarios } from '@/lib/catalogue';
import { z } from 'zod';
export const runtime='nodejs';
export async function GET(){try{const s=await requireSession();return json({customerId:s.customerId,transactions:listTransactions(s.customerId),mandates:listMandates(s.customerId),stripeConfigured:stripeConfigured(),publishableKey:process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith('pk_test_')?process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:undefined,demoMode:demoMode(),banking:await getBankingContext(s.customerId),savedPaymentMethod:Boolean(customerRecord(s.customerId)?.payment_method_id),agentMode:process.env.LLM_API_KEY?'llm':'scripted'});}catch(e){return failure(e);}}
export async function POST(req:Request){try{
  checkOrigin(req);if(!demoMode())throw new Error('Demo controls are disabled.');const s=await requireSession();
  const body=z.discriminatedUnion('action',[z.object({action:z.literal('run'),scenario:z.enum(['vip','rescue','agent','rogue']),requestId:z.string().uuid(),mandateToken:z.string().optional(),agentCredential:z.string().optional()}),z.object({action:z.literal('simulate'),transactionId:z.string().uuid()})]).parse(await readJson(req));
  if(body.action==='simulate')return json(await paymentAction(body.transactionId,s.customerId,'simulate'));
  const scenario=scenarios.find(x=>x.id===body.scenario)!;const isAgent=body.scenario==='agent'||body.scenario==='rogue';
  const agent=isAgent?await verifyAgentCredential(body.agentCredential):null;
  if(agent&&agent.customerId!==s.customerId)throw new Error('Invalid agent credential customer binding.');
  return json(await checkout({requestId:body.requestId,items:[{productId:scenario.productId,quantity:1}],...(isAgent?{mandateToken:body.mandateToken,agentId:'shopping_agent_001'}:{}),telemetry:{automated:isAgent}},{customerId:s.customerId,humanSession:true,agentId:agent?.agentId}));
}catch(e){return failure(e);}}
