import { existsSync,readFileSync,writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if(existsSync('.env.local'))console.log('.env.local already exists; preserved.');
else{
  const template=readFileSync('.env.example','utf8').replace('MANDATE_SIGNING_SECRET=',`MANDATE_SIGNING_SECRET=${randomBytes(48).toString('hex')}`).replace('SESSION_SIGNING_SECRET=',`SESSION_SIGNING_SECRET=${randomBytes(48).toString('hex')}`);
  writeFileSync('.env.local',template,{mode:0o600,flag:'wx'});console.log('Created .env.local with random signing secrets. Add Stripe test credentials to enable API payments.');
}
