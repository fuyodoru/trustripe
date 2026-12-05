import { issueMandate } from '@/lib/mandates';
import { listMandates, revokeMandate } from '@/lib/database';
import { requireSession, issueAgentCredential, checkOrigin } from '@/lib/session';
import { json, failure, readJson } from '@/lib/http';
import { z } from 'zod';
export const runtime='nodejs';
export async function GET(){try{const s=await requireSession();return json({mandates:listMandates(s.customerId)});}catch(e){return failure(e);}}
export async function POST(req:Request){try{checkOrigin(req);const s=await requireSession();const result=await issueMandate(s.customerId,await readJson(req));return json({...result,agentCredential:await issueAgentCredential(s.customerId,result.claims.agentId)});}catch(e){return failure(e);}}
export async function DELETE(req:Request){try{checkOrigin(req);const s=await requireSession();const {id}=z.object({id:z.string().uuid()}).parse(await readJson(req));revokeMandate(id,s.customerId);return json({revoked:true});}catch(e){return failure(e);}}
