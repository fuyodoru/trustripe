import type { BillingInterval, Cart } from '../types/index.ts';
export const merchants = {
  cafe_001: {name: 'Caffè Naviglio', category: 'coffee', initials: 'CN'},
  travel_001: {name: 'Atlas Travel', category: 'travel', initials: 'AT'},
  market_001: {name: 'Mercato Verde', category: 'groceries', initials: 'MV'},
  transcript_001: {name: 'Transcribe Studio', category: 'transcription', initials: 'TS'},
} as const;
export type MerchantId = keyof typeof merchants;
export const merchantIds = Object.keys(merchants) as MerchantId[];
export const merchantCategories = [...new Set(Object.values(merchants).map(merchant => merchant.category))];

export const products = [
  {id:'credit-pack',name:'Transcription credit pack',priceMinor:1200,merchantId:'transcript_001'},
  {id:'credit-membership',name:'Transcription membership',priceMinor:1200,merchantId:'transcript_001',billingInterval:'month'},
  {id:'coffee',name:'Flat white',priceMinor:450,merchantId:'cafe_001'},
  {id:'hotel',name:'Three nights in Lisbon',priceMinor:120000,merchantId:'travel_001'},
  {id:'grocery-box',name:'Weekly grocery basket',priceMinor:4500,merchantId:'market_001'},
  {id:'premium-box',name:'Premium grocery basket',priceMinor:8500,merchantId:'market_001'},
  {id:'vegetables',name:'Seasonal vegetables',priceMinor:1800,merchantId:'market_001'},
  {id:'pantry',name:'Pantry essentials',priceMinor:1500,merchantId:'market_001'},
  {id:'fruit',name:'Fresh fruit',priceMinor:1200,merchantId:'market_001'},
] as const;
export function priceCart(lines: {productId:string;quantity:number}[]): Cart {
  if (!lines.length || lines.length > 12) throw new Error('Cart must contain 1–12 products.');
  const items = lines.map(line => {
    const p = products.find(p=>p.id === line.productId);
    if (!p || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 10) throw new Error('Invalid catalogue item or quantity.');
    return {...p,quantity:line.quantity};
  });
  const billedMonthly = items.some(item => 'billingInterval' in item && item.billingInterval === 'month');
  const billingInterval: BillingInterval | undefined = billedMonthly ? 'month' : undefined;
  const merchantId = items[0].merchantId;
  if (items.some(i=>i.merchantId!==merchantId)) throw new Error('Use one merchant per checkout.');
  const amountMinor = items.reduce((sum,i)=>sum+i.priceMinor*i.quantity,0);
  return {merchantId,category:merchants[merchantId].category,currency:'EUR',amountMinor,subscription:billedMonthly,billingInterval,items:items.map(i=>({productId:i.id,name:i.name,quantity:i.quantity,unitMinor:i.priceMinor}))};
}
export const scenarios = [
  {id:'credit-pack',name:'One-time credit pack',subtitle:'Transcribe Studio · one payment',amount:'€12.00',productId:'credit-pack',merchantId:'transcript_001',actor:'AI agent',icon:'bot'},
  {id:'credit-membership',name:'Subscription substitution',subtitle:'Transcribe Studio · renews monthly',amount:'€12.00 today',productId:'credit-membership',merchantId:'transcript_001',actor:'AI agent',icon:'shield'},
  {id:'vip',name:'Silent VIP',subtitle:'A familiar morning coffee',amount:'€4.50',productId:'coffee',merchantId:'cafe_001',actor:'Human',icon:'coffee'},
  {id:'rescue',name:'False Positive Rescue',subtitle:'An unusual, legitimate trip',amount:'€1,200',productId:'hotel',merchantId:'travel_001',actor:'Human',icon:'plane'},
  {id:'agent',name:'Authorized AI Agent',subtitle:'Groceries within a €60 mandate',amount:'€45.00',productId:'grocery-box',merchantId:'market_001',actor:'AI agent',icon:'bot'},
  {id:'rogue',name:'Rogue Agent',subtitle:'The same agent exceeds its budget',amount:'€85.00',productId:'premium-box',merchantId:'market_001',actor:'AI agent',icon:'shield'},
] as const;
export type ScenarioId = typeof scenarios[number]['id'];
