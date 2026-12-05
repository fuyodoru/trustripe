import { paymentAction } from '@/lib/gateway';
import { requireSession } from '@/lib/session';
import { transactionSchema } from '@/lib/schemas';
import { json,failure } from '@/lib/http';
export const runtime='nodejs';
export async function GET(req:Request){try{const s=await requireSession();const {transactionId}=transactionSchema.parse({transactionId:new URL(req.url).searchParams.get('transactionId')});return json(await paymentAction(transactionId,s.customerId,'status'));}catch(e){return failure(e);}}
