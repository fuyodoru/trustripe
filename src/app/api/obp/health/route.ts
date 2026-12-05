import { probeObp } from '@/lib/obp';
import { requireSession } from '@/lib/session';
import { json,failure } from '@/lib/http';
export const runtime='nodejs';
export async function GET(){try{await requireSession();return json(await probeObp());}catch(e){return failure(e);}}
