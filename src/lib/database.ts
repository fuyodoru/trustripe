import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { MandateClaims, MandateRecord, Transaction } from '../types/index.ts';
let db: DatabaseSync | undefined;
export function database() {
  if (db) return db;
  const path = process.env.DATABASE_PATH || '.data/trustrail.sqlite';
  if (path !== ':memory:') mkdirSync(dirname(path),{recursive:true});
  db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS mandates (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL, agent_id TEXT NOT NULL, claims TEXT NOT NULL, token TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, spent INTEGER NOT NULL DEFAULT 0, reserved INTEGER NOT NULL DEFAULT 0, purchases INTEGER NOT NULL DEFAULT 0, reserved_purchases INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL, request_id TEXT NOT NULL, request_hash TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(customer_id,request_id));
    CREATE TABLE IF NOT EXISTS reservations (transaction_id TEXT PRIMARY KEY, mandate_id TEXT NOT NULL, amount INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'reserved');
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, transaction_id TEXT, at TEXT NOT NULL, event TEXT NOT NULL, detail TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, stripe_id TEXT, payment_method_id TEXT, setup_intent_id TEXT, consent_at TEXT);
    CREATE TABLE IF NOT EXISTS webhook_events (id TEXT PRIMARY KEY, at TEXT NOT NULL);
  `);
  return db;
}
export function atomic<T>(fn:()=>T):T {
  const d=database(); d.exec('BEGIN IMMEDIATE');
  try {const result=fn();d.exec('COMMIT');return result;} catch(e){d.exec('ROLLBACK');throw e;}
}
export function saveMandate(claims:MandateClaims,token:string) {
  database().prepare('INSERT INTO mandates (id,customer_id,agent_id,claims,token) VALUES (?,?,?,?,?)').run(claims.jti,claims.sub,claims.agentId,JSON.stringify(claims),token);
}
export function getMandate(id:string):MandateRecord | undefined {
  const r=database().prepare('SELECT * FROM mandates WHERE id=?').get(id);
  if(!r)return;
  return {id:String(r.id),customerId:String(r.customer_id),agentId:String(r.agent_id),claims:JSON.parse(String(r.claims)),token:String(r.token),revoked:Number(r.revoked),spentMinor:Number(r.spent),reservedMinor:Number(r.reserved),purchases:Number(r.purchases),reservedPurchases:Number(r.reserved_purchases)};
}
export function listMandates(customer:string) {return (database().prepare('SELECT id FROM mandates WHERE customer_id=? ORDER BY rowid DESC LIMIT 50').all(customer)).map(r=>getMandate(String(r.id))!);}
export function revokeMandate(id:string,customer:string) { database().prepare('UPDATE mandates SET revoked=1 WHERE id=? AND customer_id=?').run(id,customer); }
export function reserveMandate(id:string,txId:string,amount:number) {
  // Must run in the same BEGIN IMMEDIATE transaction as checkout claim creation.
  const r=getMandate(id); if(!r || r.revoked)throw new Error('Mandate revoked or missing.');
  if(r.claims.exp <= Date.now()/1000)throw new Error('Mandate expired.');
  if(r.spentMinor+r.reservedMinor+amount>r.claims.maxTotalMinor)throw new Error('Cumulative mandate budget exceeded.');
  if(r.purchases+r.reservedPurchases>=r.claims.maxPurchases)throw new Error('Maximum mandate purchases exceeded.');
  database().prepare('INSERT INTO reservations (transaction_id,mandate_id,amount) VALUES (?,?,?)').run(txId,id,amount);
  database().prepare('UPDATE mandates SET reserved=reserved+?, reserved_purchases=reserved_purchases+1 WHERE id=?').run(amount,id);
}
export function reconcileReservation(txId:string,status:string) {
  if(!['succeeded','canceled','failed','simulated_succeeded','simulated_canceled'].includes(status))return;
  atomic(()=>{
    const r=database().prepare("SELECT * FROM reservations WHERE transaction_id=? AND state='reserved'").get(txId);if(!r)return;
    const success=status==='succeeded'||status==='simulated_succeeded';
    database().prepare('UPDATE mandates SET reserved=reserved-?,reserved_purchases=reserved_purchases-1,spent=spent+?,purchases=purchases+? WHERE id=?').run(Number(r.amount),success?Number(r.amount):0,success?1:0,String(r.mandate_id));
    database().prepare('UPDATE reservations SET state=? WHERE transaction_id=?').run(success?'spent':'released',txId);
  });
}
export function insertTransaction(tx:Transaction) {database().prepare('INSERT INTO transactions (id,customer_id,request_id,request_hash,data) VALUES (?,?,?,?,?)').run(tx.transactionId,tx.customerId,tx.requestId,tx.requestHash,JSON.stringify(tx));}
export function updateTransaction(tx:Transaction){database().prepare('UPDATE transactions SET data=? WHERE id=?').run(JSON.stringify(tx),tx.transactionId);}
export function transaction(id:string):Transaction|undefined {const r=database().prepare('SELECT data FROM transactions WHERE id=?').get(id);return r?JSON.parse(String(r.data)):undefined;}
export function byRequest(customer:string,request:string):Transaction|undefined {const r=database().prepare('SELECT data FROM transactions WHERE customer_id=? AND request_id=?').get(customer,request);return r?JSON.parse(String(r.data)):undefined;}
export function listTransactions(customer:string):Transaction[]{return database().prepare('SELECT data FROM transactions WHERE customer_id=? ORDER BY rowid DESC LIMIT 40').all(customer).map(r=>JSON.parse(String(r.data)));}
export function audit(tx:Transaction,title:string,detail:string) {
  const at=new Date().toISOString();tx.timeline.push({at,title,detail});
  database().prepare('INSERT INTO audit (transaction_id,at,event,detail) VALUES (?,?,?,?)').run(tx.transactionId,at,title,detail);
}
export function customerRecord(id:string) {return database().prepare('SELECT * FROM customers WHERE id=?').get(id);}
export function storeCustomer(id:string,stripeId:string){database().prepare('INSERT INTO customers (id,stripe_id) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET stripe_id=excluded.stripe_id').run(id,stripeId);}
export function storeSetup(id:string,setupId:string){database().prepare('UPDATE customers SET setup_intent_id=?,consent_at=? WHERE id=?').run(setupId,new Date().toISOString(),id);}
export function storePaymentMethod(id:string,pm:string){database().prepare('UPDATE customers SET payment_method_id=? WHERE id=?').run(pm,id);}
export function recentAttempts(customer:string) {const cutoff=new Date(Date.now()-60000).toISOString();return listTransactions(customer).filter(t=>t.createdAt>cutoff).length;}
