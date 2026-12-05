import type { ActorType, BankingContext, Cart, RiskAssessment, Telemetry } from '../types/index.ts';
export function assessRisk(cart:Cart,actor:ActorType,bank:BankingContext|null,telemetry:Telemetry={}):RiskAssessment {
  const factors:RiskAssessment['factors']=[{code:'BASELINE',description:'Prototype baseline',impact:20,source:'risk-policy-v1'}];
  const add=(code:string,description:string,impact:number,source:string)=>factors.push({code,description,impact,source});
  const usable=bank&&bank.currency===cart.currency&&bank.balanceMinor!==null&&bank.averageTransactionMinor!==null;
  if(!usable)add('MISSING_CONTEXT','Account context missing or currency incompatible',15,'banking-adapter');
  if(usable && bank.knownMerchants.includes(cart.merchantId))add('KNOWN_MERCHANT','Established merchant relationship',-10,bank.source);
  else add('NEW_MERCHANT','No established merchant history',15,bank?.source||'banking-adapter');
  if(usable && bank.averageTransactionMinor!>0 && cart.amountMinor>bank.averageTransactionMinor!*4)add('UNUSUAL_AMOUNT','Purchase is more than 4× typical transaction',25,bank.source);
  if((telemetry.recentAttempts||0)>=6)add('VELOCITY','Six or more recent gateway requests',20,'server-request-history');
  if(telemetry.locationAnomaly)add('LOCATION','Unexplained session location anomaly (demo telemetry)',15,'session-telemetry');
  if(telemetry.automated && actor!=='authorized_agent')add('AUTOMATION','Automated behavior without delegated authorization',25,'session-telemetry');
  const score=Math.max(0,Math.min(100,factors.reduce((sum,f)=>sum+f.impact,0)));
  const financialWarning=bank?.balanceMinor!==null&&bank?.balanceMinor!==undefined&&bank.currency===cart.currency&&cart.amountMinor>bank.balanceMinor*.8?'This purchase uses more than 80% of the available account balance.':undefined;
  return {score,factors,financialWarning};
}
export function routeRisk(score:number){return score<=35?'ALLOW':score<=75?'STEP_UP':'BLOCK';}
