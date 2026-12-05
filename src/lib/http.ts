import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
export const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
export function failure(e:unknown){
  if(e instanceof ZodError)return json({error:'Invalid request.',issues:e.issues.map(i=>({path:i.path,message:i.message}))},400);
  const message=e instanceof Error?e.message:'Request failed.';
  const safe=/required|expired|Invalid|not found|not authorized|No |must |already |conflict|Cross-origin|Only |incomplete|exceed|cannot|disabled/i.test(message);
  return json({error:safe?message:'The operation could not be completed. Check the server integration configuration.'},/session is required|credential/.test(message)?401:400);
}
export async function readJson(req:Request){const text=await req.text();if(text.length>20000)throw new Error('Invalid request size.');return JSON.parse(text);}
