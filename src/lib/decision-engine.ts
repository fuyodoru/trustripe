import type { Decision, RiskAssessment } from '../types/index.ts';
import { routeRisk } from './risk-engine.ts';
export function decide(authorityViolations:string[],risk:RiskAssessment|null,financialViolations:string[]=[]):Decision {
  if(authorityViolations.length||financialViolations.length)return 'BLOCK';
  return risk?routeRisk(risk.score):'STEP_UP';
}
