'use client';
import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowRight, Bot, ChevronRight, CircleHelp, CreditCard, ExternalLink, LayoutDashboard, LockKeyhole, Play, RefreshCw, ShieldCheck, X, Terminal, LoaderCircle } from 'lucide-react';
import type { BankingContext, MandateRecord, Transaction, PaymentResult } from '@/types';
import { merchants,scenarios,type ScenarioId } from '@/lib/catalogue';
import { Brand, money, Modal, Outcome, ScenarioIcon } from './ui';
import { Inspector } from './inspector';
import { AgentPanel,MandateForm,type AgentAuthority } from './agent-panel';
import { StripeForm } from './stripe-form';
type View='dashboard'|'checkout'|'agent';
interface Snapshot {customerId:string;transactions:Transaction[];mandates:MandateRecord[];stripeConfigured:boolean;publishableKey?:string;demoMode:boolean;banking:{context:BankingContext|null;status:string};savedPaymentMethod:boolean;agentMode:string}
interface Result {transaction:Transaction;payment?:PaymentResult}
async function api<T>(url:string,body?:unknown,method='POST'):Promise<T>{const r=await fetch(url,{method:body===undefined?'GET':method,headers:body===undefined?undefined:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Request failed.');return d;}
export function Workspace({initialView}:{initialView:View}){
  const [view,setView]=useState<View>(initialView);const [snapshot,setSnapshot]=useState<Snapshot>();const [selected,setSelected]=useState<ScenarioId>(initialView==='checkout'?'vip':'flowers-delivery');const [tx,setTx]=useState<Transaction|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [authority,setAuthority]=useState<AgentAuthority|null>(null);const [mandateOpen,setMandateOpen]=useState(false);const [payment,setPayment]=useState<PaymentResult>();const [paymentOpen,setPaymentOpen]=useState(false);const [setupSecret,setSetupSecret]=useState('');const [setupConsent,setSetupConsent]=useState(false);const [setupOpen,setSetupOpen]=useState(false);const [feed,setFeed]=useState<{tool:string;detail:string}[]>([]);const [probe,setProbe]=useState('');
  const refresh=useCallback(async()=>{const data=await api<Snapshot>('/api/demo');setSnapshot(data);setTx(current=>current?data.transactions.find(t=>t.transactionId===current.transactionId)||current:null);return data;},[]);
  useEffect(()=>{let mounted=true;async function init(){try{await api('/api/session',{});if(mounted)await refresh();}catch(e){if(mounted)setError(e instanceof Error?e.message:'Unable to start customer session.');}}void init();return()=>{mounted=false;};},[refresh]);
  async function perform(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Operation failed.');}finally{setBusy(false);}}
  async function accept(result:Result){setTx(result.transaction);const matched=scenarios.find(s=>s.productId===result.transaction.cart.items[0]?.productId);if(matched)setSelected(matched.id);setPayment(result.payment);if(result.payment?.clientSecret&&['requires_payment_method','requires_action','requires_confirmation'].includes(result.payment.status))setPaymentOpen(true);await refresh();}
  async function createMandate(input:Record<string,unknown>){await perform(async()=>{const r=await api<{token:string;claims:{jti:string};agentCredential:string}>('/api/mandates',input);setAuthority({token:r.token,credential:r.agentCredential,id:r.claims.jti});setMandateOpen(false);await refresh();});}
  async function runScenario(){
    if (needsMandate) {
      setMandateOpen(true);
      return;
    }
    await perform(async()=>{
      const credentials = scenario.actor==='AI agent' && authority
        ? {mandateToken:authority.token,agentCredential:authority.credential}
        : {};
      const result = await api<Result>('/api/demo',{action:'run',scenario:selected,requestId:crypto.randomUUID(),...credentials});
      await accept(result);
    });
  }
  async function action(kind:'capture'|'cancel'|'status'|'simulate'|'retry'){if(!tx)return;await perform(async()=>{const r=kind==='status'?await api<Result>(`/api/payments/status?transactionId=${tx.transactionId}`):kind==='simulate'?await api<Result>('/api/demo',{action:'simulate',transactionId:tx.transactionId}):await api<Result>(`/api/payments/${kind}`,{transactionId:tx.transactionId});await accept(r);});}
  async function finishPayment(){if(!tx)return;const r=await api<Result>(`/api/payments/status?transactionId=${tx.transactionId}`);setTx(r.transaction);setPayment(r.payment);setPaymentOpen(false);await refresh();}
  async function runAgent(prompt:string){if(!authority)return;await perform(async()=>{const r=await api<Partial<Result>&{feed:{tool:string;detail:string}[];note?:string}>('/api/agent',{prompt,mandateToken:authority.token,agentCredential:authority.credential,requestId:crypto.randomUUID()});setFeed(r.feed);if(r.transaction){await accept({transaction:r.transaction,payment:r.payment});setView('dashboard');}});}
  async function setup(){await perform(async()=>{const r=await api<{clientSecret:string}>('/api/payments/setup',{consent:true});setSetupSecret(r.clientSecret);});}
  const scenario=scenarios.find(s=>s.id===selected)!;
  const merchant = merchants[scenario.merchantId];
  const transcriptionDemo = scenario.merchantId==='transcript_001';
  const activeMandate = snapshot?.mandates.find(mandate=>mandate.id===authority?.id);
  const hasScenarioMandate = Boolean(activeMandate?.claims.allowedMerchantIds.includes(scenario.merchantId)
    && !activeMandate.revoked && activeMandate.claims.exp > Date.now()/1000);
  const needsMandate = scenario.actor==='AI agent' && !hasScenarioMandate;
  const live=snapshot?.stripeConfigured;

  function scenarioCard(s: (typeof scenarios)[number]) {
    const result = activeMandate
      ? snapshot?.transactions.find(t=>t.mandateId===activeMandate.id && t.cart.items[0]?.productId===s.productId)
      : undefined;
    return <button className={`scenario-card ${selected===s.id?'selected':''}`} key={s.id}
      onClick={()=>setSelected(s.id)} disabled={busy} aria-pressed={selected===s.id}>
      <div className="scenario-top"><span className="scenario-icon"><ScenarioIcon name={s.icon}/></span></div>
      <strong>{s.name}</strong><p>{s.subtitle}</p>
      <div className="scenario-bottom"><span>{s.amount}</span>{result?<Outcome value={result.decision}/>:<span>{s.actor}<ArrowRight size={13}/></span>}</div>
    </button>;
  }
  return <div className="app-shell"><aside className="sidebar"><Brand/><div className="workspace-label">PAYMENT WORKSPACE</div><nav aria-label="Main navigation">{([{id:'dashboard',label:'Judge Inspector',Icon:LayoutDashboard},{id:'checkout',label:'Checkout',Icon:CreditCard},{id:'agent',label:'AI agent control',Icon:Bot}] as const).map(({id,label,Icon})=><button key={id} onClick={()=>setView(id)} className={`nav-item ${view===id?'active':''}`}><Icon size={18}/><span>{label}</span>{view===id&&<ChevronRight size={15}/>}</button>)}</nav><div className="sidebar-note"><div className="sidebar-note-icon"><ShieldCheck size={20}/></div><strong>Human control.<br/>Agent freedom.</strong><p>Spending authority first.<br/>Contextual security second.</p><div className="sandbox-label"><span className="dot indigo-dot"/>HACKATHON SANDBOX</div></div><a className="sidebar-doc-link" href="https://docs.stripe.com/testing" target="_blank" rel="noreferrer"><CircleHelp size={16}/>Stripe test documentation<ExternalLink size={12}/></a><div className="sidebar-footer"><div className="avatar">DC</div><div><strong>Demo customer</strong><span>Server-established session</span></div><LockKeyhole size={13}/></div></aside>
    <div className="main-shell"><header className="topbar"><div className="breadcrumb">Workspace<ChevronRight size={13}/><span>{view==='dashboard'?'Judge Inspector':view==='checkout'?'Checkout':'AI agent control'}</span></div><div className="topbar-right"><span className="sandbox-tag">Test environment</span><div className="avatar small-avatar">DC</div></div></header>
      <main><div className="page-heading"><div><h1>{view==='dashboard'?'Does the whole checkout match?':view==='checkout'?'A safer way to pay.':'Your agent. Your rules.'}</h1><p>{view==='dashboard'?'Trustripe checks the all-in price and renewal terms against what you actually asked for before an AI agent can pay.':view==='checkout'?'A familiar checkout, backed by an adaptive security gateway.':'Delegate purchases with clear limits and verifiable spending authority.'}</p></div><button className="button secondary" disabled={busy||!snapshot} onClick={()=>void perform(async()=>{await refresh();})}><RefreshCw size={15}/>Refresh</button></div>
      {error&&<div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={()=>setError('')}><X size={16}/></button></div>}
      <div className="integration-bar"><div><span className={`status-led ${live?'connected':''}`}/><strong>Stripe</strong><span>{live?'Test API configured':'Simulation · test keys needed'}</span></div><div><span className={`status-led ${snapshot?.banking.context?.source!=='fixture'&&snapshot?.banking.context?'connected':''}`}/><strong>Open Bank Project</strong><span>{snapshot?.banking.context?.source==='fixture'?'Fixture data':snapshot?.banking.context?'Live MCP':'Unavailable'}</span></div><button onClick={()=>void perform(async()=>{const r=await api<{tools:{name:string}[]}>('/api/obp/health');setProbe(`MCP connected. Discovered: ${r.tools.map(t=>t.name).join(', ')}`);})} disabled={busy||!snapshot}>Probe MCP<ArrowRight size={13}/></button></div>
      {probe&&<p className="notice">{probe}</p>}
      {view==='agent'?<AgentPanel authority={authority} mandates={snapshot?.mandates||[]} mode={snapshot?.agentMode||'scripted'} busy={busy} onCreate={createMandate} onRevoke={id=>void perform(async()=>{await api('/api/mandates',{id},'DELETE');if(id===authority?.id)setAuthority(null);await refresh();})} onRun={p=>void runAgent(p)} onSetup={()=>{setSetupSecret('');setSetupConsent(false);setSetupOpen(true);}} saved={snapshot?.savedPaymentMethod||false}/>:<>
        {view==='dashboard'?<>
          <div className="section-heading"><h2>Customer instruction</h2></div>
          <p className="demo-instruction">“Order flowers for my mum. Up to €30 total. Just this once.”</p>
          <div className="scenario-grid featured-scenarios">{scenarios.filter(s=>s.merchantId==='florist_001').map(scenarioCard)}</div>
          <details className="other-scenarios">
            <summary>Other checkout scenarios</summary>
            <div className="scenario-grid">{scenarios.filter(s=>s.merchantId!=='florist_001').map(scenarioCard)}</div>
          </details>
        </>:<>
          <div className="section-heading"><h2>Choose your purchase</h2></div>
          <div className="scenario-grid">{scenarios.map(scenarioCard)}</div>
          <section className="panel checkout-panel"><div className="merchant-avatar">{merchant.initials}</div><div><span className="small muted">{scenario.actor} · server-priced cart</span><h2>{merchant.name}</h2><p>{scenario.subtitle}</p></div><strong className="checkout-amount">{scenario.amount}</strong></section>
        </>}
        {selected==='flowers-delivery'&&<p className="notice">The bouquet is €25, but delivery adds €10. Trustripe checks the €35 total against the €30 limit before Stripe is called.</p>}
        {selected==='flowers-subscription'&&<p className="notice">The offer renews at €25/month and adds €10 delivery today. The agent was told “just this once” and capped at €30 total.</p>}
        <div className="run-bar"><div><span className="run-ready"><Activity size={15}/>{busy?'Processing request…':snapshot?'Gateway ready':'Starting session…'}</span><span className="small muted">{scenario.actor==='AI agent'?(needsMandate?'Customer approval required':'Signed mandate attached'):selected==='rescue'?'Manual capture + Stripe authentication':'Automatic capture'}</span></div><button className="button primary" disabled={busy||!snapshot} onClick={()=>void runScenario()}>{busy?<LoaderCircle className="spin" size={16}/>:<Play size={14} fill="currentColor"/>}{needsMandate?'Approve one-time mandate':`Run ${scenario.name}`}<ArrowRight size={15}/></button></div>
        {!live&&<p className="simulation-note"><Terminal size={14}/>Payment execution is simulated until Stripe test keys are configured. Mandate verification and gateway decisions run for real.</p>}
        <Inspector tx={tx} banking={snapshot?.banking} onAction={a=>void action(a)} busy={busy}/>
      </>}
      {feed.length>0&&<section className="panel"><div className="panel-heading"><h2>Agent activity</h2><Bot size={18}/></div>{feed.map((f,i)=><div className="feed-row" key={i}><code>{f.tool}</code><span>{f.detail}</span></div>)}</section>}
      <section className="panel history-panel"><div className="panel-heading"><h2>Recent transactions</h2><span className="small muted">{snapshot?.transactions.length||0} requests in this session</span></div><div className="table-scroll"><table><thead><tr><th>Transaction</th><th>Actor</th><th>Amount</th><th>Decision</th><th>Payment status</th><th>Time</th></tr></thead><tbody>{snapshot?.transactions.length?snapshot.transactions.map(t=><tr key={t.transactionId} className={t.transactionId===tx?.transactionId?'selected-row':''} onClick={()=>{setTx(t);setView('dashboard');}} tabIndex={0} role="button" onKeyDown={e=>{if(e.key==='Enter'){setTx(t);setView('dashboard');}}}><td><strong>{merchants[t.cart.merchantId as keyof typeof merchants]?.name}</strong><span>{t.cart.items.map(item=>item.name).join(', ')}</span><span className="mono">{t.transactionId.slice(0,8)}</span></td><td>{t.verifiedAgentId?'Verified agent':t.actorType==='human_session'?'Human session':t.actorType==='authorized_agent'?'Authorized agent':'Unverified actor'}</td><td>{money(t.cart.amountMinor)}</td><td><Outcome value={t.decision}/></td><td className="mono">{t.paymentStatus}</td><td>{new Date(t.createdAt).toLocaleTimeString('en-GB')}</td></tr>):<tr><td colSpan={6} className="empty-table">No transactions yet. Run a scenario to inspect the full decision.</td></tr>}</tbody></table></div></section>
      <footer className="page-footer"><span><ShieldCheck size={14}/>Trustripe · Adaptive payment security</span><span>Built for humans and the agents they trust.</span></footer></main>
    </div>
    {mandateOpen&&<Modal title="Approve agent spending authority" onClose={()=>setMandateOpen(false)}><MandateForm onCreate={createMandate} busy={busy} initialMerchant={scenario.merchantId} initialBudget={transcriptionDemo?12:scenario.merchantId==='florist_001'?30:60}/></Modal>}
    {paymentOpen&&payment?.clientSecret&&<Modal title="Stripe test checkout" onClose={()=>setPaymentOpen(false)}>{snapshot?.publishableKey?<><p className="small muted">{tx?.actorType==='authorized_agent'?'Human intervention / on-session fallback. ':''}{tx?.decision==='STEP_UP'?'Stripe authenticates the cardholder. You approve capture after authorization.':'Complete the payment using Stripe’s test payment form.'}</p><StripeForm publishableKey={snapshot.publishableKey} clientSecret={payment.clientSecret} onDone={finishPayment}/></>:<p className="notice">Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to a matching pk_test_ key, then restart the app. No completed payment is being claimed.</p>}</Modal>}
    {setupOpen&&<Modal title="Save an agent test payment method" onClose={()=>setSetupOpen(false)}>{!setupSecret?<><p className="muted small">Allow your approved agent to charge a saved Stripe test card for unscheduled purchases within the mandate’s limits. Amounts come from the server catalogue. Revoke the mandate at any time to stop future purchases.</p><label className="checkbox-label"><input type="checkbox" checked={setupConsent} onChange={e=>setSetupConsent(e.target.checked)}/>I consent to save this test payment method for these future off-session purchases.</label><button className="button primary" disabled={!setupConsent||busy||!live} onClick={()=>void setup()}>Continue to Stripe</button>{!live&&<p className="notice">Stripe test keys are required for saved-payment-method setup.</p>}</>:snapshot?.publishableKey?<StripeForm publishableKey={snapshot.publishableKey} clientSecret={setupSecret} setup onDone={async()=>{await api('/api/payments/setup',{},'PATCH');setSetupOpen(false);await refresh();}}/>:<p className="notice">Matching Stripe publishable test key is required.</p>}</Modal>}
  </div>;
}
