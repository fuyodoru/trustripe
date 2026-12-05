import { checkout } from '@/lib/gateway';
import { readSession, verifyAgentCredential, checkOrigin } from '@/lib/session';
import { json, failure, readJson } from '@/lib/http';
export const runtime='nodejs';
export async function POST(req:Request){try{
  checkOrigin(req);const session=await readSession();const bearer=req.headers.get('authorization')?.replace(/^Bearer /,'');const agent=await verifyAgentCredential(bearer);
  if(!session&&!agent)throw new Error('Customer session or agent credential required.');
  if(session&&agent&&session.customerId!==agent.customerId)throw new Error('Invalid customer and agent binding.');
  return json(await checkout(await readJson(req),{customerId:(agent||session)!.customerId,humanSession:Boolean(session),agentId:agent?.agentId}));
}catch(e){return failure(e);}}
