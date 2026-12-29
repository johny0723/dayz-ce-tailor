import {deliver} from '../core/discord';
process.stdin.resume();
process.stdin.on('end',()=>process.exit());
async function poll(){
  try{await deliver();}catch{ /* Retry on next poll. */ }
  setTimeout(poll,3000);
}
void poll();
