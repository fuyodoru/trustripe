import { probeObp } from '../src/lib/obp.ts';
try{console.log(JSON.stringify(await probeObp(),null,2));}catch(e){console.error(JSON.stringify({connected:false,error:e instanceof Error?e.message:'Unknown connection error',at:new Date().toISOString()}));process.exitCode=1;}
