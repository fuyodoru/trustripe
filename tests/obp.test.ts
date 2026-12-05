import { describe,expect,it } from 'vitest';
import { decimalMinor,normalizeObp,unwrapResponse } from '../src/lib/obp';
describe('OBP normalization',()=>{
  it('uses exact minor units and rejects malformed/overprecision amounts',()=>{expect(decimalMinor('12.34')).toBe(1234);expect(decimalMinor('-0.20')).toBe(-20);expect(decimalMinor('1.234')).toBeNull();expect(decimalMinor('NaN')).toBeNull();});
  it('uses debits in the correct currency for spending and history',()=>{const r=normalizeObp({balance:{currency:'EUR',amount:'1000.00'}},{transactions:[{details:{value:{amount:'-12.34',currency:'EUR'},posted:new Date().toISOString()},counterparty:{name:'cafe_001'}},{details:{value:{amount:'200.00',currency:'EUR'}}},{details:{value:{amount:'-700.00',currency:'USD'}}}]});expect(r).toMatchObject({source:'obp-mcp',balanceMinor:100000,averageTransactionMinor:1234,spendingLast24hMinor:1234,recentTransactionCount:1,knownMerchants:['cafe_001']});});
  it('unwraps successful router responses and rejects consent or HTTP errors',()=>{expect(unwrapResponse({status_code:200,response:{balance:10}})).toEqual({balance:10});expect(()=>unwrapResponse({status_code:401,response:{}})).toThrow();expect(()=>unwrapResponse({consent_required:true})).toThrow();});
  it('does not label unsupported account structures as live context',()=>{expect(()=>normalizeObp({},{})).toThrow(/balance/);expect(()=>normalizeObp({balance:{currency:'EUR',amount:'10'}},{})).toThrow(/history/);});
});
