import { setupPayment,finalizeSetup } from '@/lib/payment-service';
import { requireSession,checkOrigin } from '@/lib/session';
import { json,failure,readJson } from '@/lib/http';
import { z } from 'zod';
export const runtime='nodejs';
export async function POST(req:Request){try{checkOrigin(req);const s=await requireSession();z.object({consent:z.literal(true)}).parse(await readJson(req));return json(await setupPayment(s.customerId));}catch(e){return failure(e);}}
export async function PATCH(req:Request){try{checkOrigin(req);const s=await requireSession();return json(await finalizeSetup(s.customerId));}catch(e){return failure(e);}}
