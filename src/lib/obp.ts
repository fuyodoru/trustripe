import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { demoMode } from './config.ts';
import type { BankingContext } from '../types/index.ts';
export interface BankingResult {context:BankingContext|null;status:string}
export const fixtureContext=():BankingContext=>({source:'fixture',currency:'EUR',balanceMinor:425000,averageTransactionMinor:6500,spendingLast24hMinor:8200,recentTransactionCount:3,knownMerchants:['cafe_001','market_001'],lastUpdated:new Date().toISOString()});
const cache=new Map<string,{expires:number;value:BankingResult}>();
const timeout=12000;
function headers(){return {...(process.env.OBP_ACCESS_TOKEN?{Authorization:`Bearer ${process.env.OBP_ACCESS_TOKEN}`} : {}),...(process.env.OBP_CONSENT_JWT?{'Consent-JWT':process.env.OBP_CONSENT_JWT}:{})};}
export async function connectObp(){
  const client=new Client({name:'trustrail',version:'0.1.0'},{capabilities:{}});
  const transport=new StreamableHTTPClientTransport(new URL(process.env.OBP_MCP_URL||'https://apisandbox-mcp.openbankproject.com/mcp'),{requestInit:{headers:headers()},fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(timeout)})});
  try{await client.connect(transport);return client;}catch(e){await client.close().catch(()=>{});throw e;}
}
export async function probeObp(){
  const client=await connectObp();
  try{
    const tools=[];let cursor:string|undefined;
    do{const page=await client.listTools({cursor},{timeout});tools.push(...page.tools);cursor=page.nextCursor;}while(cursor&&tools.length<100);
    const discovery=tools.find(t=>t.name==='list_endpoints_by_tag');
    const endpoints=discovery?unpack(await client.callTool({name:discovery.name,arguments:{tags:['Account','Transaction']}},undefined,{timeout})):null;
    const configuredSchemas=[];
    if(tools.some(t=>t.name==='get_endpoint_schema'))for(const id of [process.env.OBP_BALANCE_ENDPOINT_ID,process.env.OBP_TRANSACTIONS_ENDPOINT_ID].filter((x):x is string=>Boolean(x))){configuredSchemas.push(unpack(await client.callTool({name:'get_endpoint_schema',arguments:{endpoint_id:id}},undefined,{timeout})));}
    return {endpoints,configuredSchemas,connected:true,at:new Date().toISOString(),tools:tools.map(t=>({name:t.name,description:t.description,inputSchema:t.inputSchema})),auth:{hasBearer:Boolean(process.env.OBP_ACCESS_TOKEN),hasConsent:Boolean(process.env.OBP_CONSENT_JWT)},note:'Account retrieval requires reviewed endpoint schemas and sandbox account consent.'};
  }finally{await client.close();}
}
function unpack(result:unknown):unknown {
  const r=result as {structuredContent?:unknown;isError?:boolean;content?:{type:string;text?:string}[]};
  if(r.isError)throw new Error('OBP tool returned an error or requires consent.');
  if(r.structuredContent)return unwrapResponse(r.structuredContent);
  const str=r.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n')||'';
  try{return unwrapResponse(JSON.parse(str));}catch{throw new Error('OBP response is not structured account data or requires consent.');}
}
export function unwrapResponse(value:unknown):unknown {
  const r=value as {status_code?:number;response?:unknown;consent_required?:boolean};
  if(r?.consent_required || (r?.status_code && (r.status_code<200||r.status_code>=300)))throw new Error('OBP request failed or requires consent.');
  return r?.response!==undefined?r.response:value;
}
export function decimalMinor(value:unknown):number|null {
  if(typeof value!=='string'&&typeof value!=='number')return null;
  const s=String(value);if(!/^-?\d+(\.\d{1,2})?$/.test(s))return null;
  const n=Math.round(Number(s)*100);return Number.isSafeInteger(n)?n:null;
}
export function normalizeObp(balance:unknown,history:unknown):BankingContext{
  const b=balance as {balance?:{currency?:string;amount?:string};balances?:{balance?:{currency?:string;amount?:string}}[]};
  const account=b.balance||b.balances?.[0]?.balance;
  if(!account?.currency||decimalMinor(account.amount)===null)throw new Error('Unsupported or incomplete OBP balance schema.');
  const h=history as {transactions?:{details?:{value?:{amount?:string;currency?:string};posted?:string};counterparty?:{name?:string}}[]};
  if(!Array.isArray(h.transactions))throw new Error('Unsupported OBP history schema.');
  const outgoing=h.transactions.map(t=>({amount:decimalMinor(t.details?.value?.amount),currency:t.details?.value?.currency,date:t.details?.posted,merchant:t.counterparty?.name})).filter(t=>t.amount!==null&&t.amount<0&&t.currency===account.currency);
  const sum=outgoing.reduce((s,t)=>s+Math.abs(t.amount!),0);const cutoff=Date.now()-86400000;
  return {source:'obp-mcp',currency:account.currency,balanceMinor:decimalMinor(account.amount),averageTransactionMinor:outgoing.length?Math.round(sum/outgoing.length):null,spendingLast24hMinor:outgoing.filter(t=>t.date&&Date.parse(t.date)>=cutoff).reduce((s,t)=>s+Math.abs(t.amount!),0),recentTransactionCount:outgoing.filter(t=>t.date&&Date.parse(t.date)>=cutoff).length,knownMerchants:[...new Set(outgoing.map(t=>t.merchant).filter((s):s is string=>Boolean(s)))],lastUpdated:new Date().toISOString()};
}
export async function getBankingContext(customerId:string):Promise<BankingResult>{
  const cached=cache.get(customerId);if(cached&&cached.expires>Date.now())return cached.value;
  let value:BankingResult;
  if(!process.env.OBP_ACCESS_TOKEN&&!process.env.OBP_CONSENT_JWT){value={context:demoMode()?fixtureContext():null,status:'No OBP credentials. '+(demoMode()?'Explicit sandbox fixture active.':'Banking context unavailable.')};}
  else if(!process.env.OBP_BALANCE_ENDPOINT_ID||!process.env.OBP_TRANSACTIONS_ENDPOINT_ID){value={context:demoMode()?fixtureContext():null,status:'OBP credentials present; endpoint discovery/configuration pending. '+(demoMode()?'Fixture active.':'No context.')};}
  else{
    // This sandbox binds one configured account to this local demo. Never reuse this adapter as multi-tenant identity infrastructure.
    try{
      const client=await connectObp();
      try{
        const list=await client.listTools({}, {timeout});const tool=list.tools.find(t=>t.name==='call_obp_api');
        if(!tool)throw new Error('Deployed MCP lacks reviewed call_obp_api tool. Run discovery.');
        const properties=tool.inputSchema.properties||{};
        if(!('endpoint_id' in properties))throw new Error('Unsupported router schema; review tool discovery output.');
        // Operation IDs are configured only after tag discovery and full schema review.
        const call=(endpoint:string)=>client.callTool({name:tool.name,arguments:{endpoint_id:endpoint,path_params:{BANK_ID:process.env.OBP_BANK_ID||'',ACCOUNT_ID:process.env.OBP_ACCOUNT_ID||'',VIEW_ID:process.env.OBP_VIEW_ID||'owner'},...(process.env.OBP_CONSENT_JWT?{headers:{'Consent-JWT':process.env.OBP_CONSENT_JWT}}:{})}},undefined,{timeout});
        const [balance,history]=await Promise.all([call(process.env.OBP_BALANCE_ENDPOINT_ID!),call(process.env.OBP_TRANSACTIONS_ENDPOINT_ID!)]);
        value={context:normalizeObp(unpack(balance),unpack(history)),status:'Live OBP MCP account context retrieved.'};
      }finally{await client.close();}
    }catch{value={context:demoMode()?fixtureContext():null,status:'OBP request failed, authentication/consent required, or schema unsupported. '+(demoMode()?'Explicit fixture fallback active.':'Context unavailable.')};}
  }
  cache.set(customerId,{expires:Date.now()+30000,value});return value;
}
