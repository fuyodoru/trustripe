import { establishSession, checkOrigin } from '@/lib/session';
import { json, failure } from '@/lib/http';
export const runtime='nodejs';
export async function POST(req:Request){try{checkOrigin(req);return json(await establishSession());}catch(e){return failure(e);}}
