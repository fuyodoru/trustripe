import { runAgent } from '@/lib/agent';
import { requireSession,verifyAgentCredential,checkOrigin } from '@/lib/session';
import { json,failure,readJson } from '@/lib/http';
import { z } from 'zod';
export const runtime='nodejs';
export async function POST(req:Request){try{
  checkOrigin(req);const s=await requireSession();const input=z.object({prompt:z.string().min(1).max(1000),mandateToken:z.string().max(8000),agentCredential:z.string().max(8000),requestId:z.string().uuid()}).parse(await readJson(req));
  const agent=await verifyAgentCredential(input.agentCredential);if(!agent||agent.customerId!==s.customerId)throw new Error('Valid bound agent credential required.');
  return json(await runAgent(input,{customerId:s.customerId,humanSession:false,agentId:agent.agentId}));
}catch(e){return failure(e);}}
