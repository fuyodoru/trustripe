import { SignJWT, jwtVerify } from 'jose';
import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { signingSecret, demoMode } from './config.ts';
import type { Session } from '../types/index.ts';
const cookieName='trustrail_session';
export async function establishSession():Promise<Session>{
  const existing=await readSession();if(existing)return existing;
  if(!demoMode())throw new Error('Demo session enrollment is disabled. Production identity is outside hackathon scope.');
  const session={customerId:`demo_${randomUUID()}`,sessionId:randomUUID()};
  const token=await new SignJWT({...session}).setProtectedHeader({alg:'HS256'}).setIssuedAt().setIssuer('trustrail-session').setAudience('trustrail-ui').setExpirationTime('8h').sign(signingSecret('session'));
  (await cookies()).set(cookieName,token,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/',maxAge:28800});
  return session;
}
export async function readSession():Promise<Session|null>{
  const token=(await cookies()).get(cookieName)?.value;if(!token)return null;
  try{const {payload}=await jwtVerify(token,signingSecret('session'),{algorithms:['HS256'],issuer:'trustrail-session',audience:'trustrail-ui'});if(typeof payload.customerId!=='string'||typeof payload.sessionId!=='string')return null;return {customerId:payload.customerId,sessionId:payload.sessionId};}catch{return null;}
}
export async function requireSession(){const session=await readSession();if(!session)throw new Error('A demo customer session is required.');return session;}
export function checkOrigin(req:Request){
  const origin=req.headers.get('origin');const fetchSite=req.headers.get('sec-fetch-site');
  const expected=new URL(req.url);
  // Next can normalize its internal URL to localhost while the public Host is 127.0.0.1.
  // Compare to the actual request Host rather than accepting arbitrary forwarded origins.
const host = req.headers.get('host');
if (host) {
  expected.port = '';
  expected.host = host;
}
  if(fetchSite==='cross-site'||(origin&&origin!==expected.origin))throw new Error('Cross-origin mutation rejected.');
}
export async function issueAgentCredential(customerId:string,agentId:string){return new SignJWT({customerId,agentId,purpose:'agent'}).setProtectedHeader({alg:'HS256'}).setIssuedAt().setIssuer('trustrail-session').setAudience('trustrail-agent').setExpirationTime('24h').sign(signingSecret('session'));}
export async function verifyAgentCredential(credential:string|undefined):Promise<{customerId:string;agentId:string}|null>{
  if(!credential)return null;
  try{const {payload}=await jwtVerify(credential,signingSecret('session'),{algorithms:['HS256'],issuer:'trustrail-session',audience:'trustrail-agent'});return typeof payload.customerId==='string'&&typeof payload.agentId==='string'&&payload.purpose==='agent'?{customerId:payload.customerId,agentId:payload.agentId}:null;}catch{return null;}
}
