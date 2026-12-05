import { paymentAction } from '@/lib/gateway';
import { requireSession,checkOrigin } from '@/lib/session';
import { transactionSchema } from '@/lib/schemas';
import { json,failure,readJson } from '@/lib/http';
export const runtime='nodejs';
export async function POST(req:Request){try{checkOrigin(req);const s=await requireSession();const {transactionId}=transactionSchema.parse(await readJson(req));return json(await paymentAction(transactionId,s.customerId,'capture'));}catch(e){return failure(e);}}
