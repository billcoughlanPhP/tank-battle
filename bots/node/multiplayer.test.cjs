const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {setServer}=require('./common.cjs');
const {createCounterTank}=require('./tank1-counter.cjs');
const {createTacticalTank}=require('./tank2-cover.cjs');
const {createSpawnHunter}=require('./spawn-hunter.cjs');
const calls=[];
const server=http.createServer((req,res)=>{req.resume();calls.push({key:req.headers['x-api-key'],url:req.url});res.setHeader('Content-Type','application/json');res.end('{"success":true}');});
before(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));setServer('http://127.0.0.1:'+server.address().port);});
after(async()=>{await new Promise(resolve=>server.close(resolve));});
function state(count) {
  const effects={shield:0,rapidFire:0,speedBoost:0,empDisabled:0};
  return {tick:0,score:Object.fromEntries(Array.from({length:count},(_,i)=>[`tank${i+1}`,0])),events:[],
    matchStats:Object.fromEntries(Array.from({length:count},(_,i)=>[`tank${i+1}`,{deaths:0}])),
    grid:{width:12,height:12,cells:Array.from({length:12},()=>Array(12).fill(0)),elevation:Array.from({length:12},()=>Array(12).fill(1)),powerUps:[]},
    tanks:Array.from({length:count},(_,i)=>({id:`tank${i+1}`,x:[3,9,9,3,6,6][i],y:[3,9,3,9,3,9][i],hp:100,alive:true,effects,chassisRotation:135,turretRotation:0,fireCooldownRemaining:0}))};
}
for(const [name,factory]of [['counter',createCounterTank],['cover',createTacticalTank],['spawn-hunter',createSpawnHunter]]) {
  test(`${name} works in either duel slot and all six free-for-all slots`,async()=>{
    for(const count of [2,3,6])for(let i=0;i<count;i++) {
      const snapshot=state(count),tank=snapshot.tanks[i],key=`key-${name}-${count}-${i}`,start=calls.length;
      const control=factory({log:()=>{}});
      await control(tank,snapshot,key,async()=>{},async()=>({success:true}));
      assert.ok(calls.length>start);assert.ok(calls.slice(start).every(call=>call.key===key));
      // The selected enemy dies; the next decision must retarget/reset safely.
      snapshot.tick=1;snapshot.tanks.find(other=>other.id!==tank.id).alive=false;
      await control(tank,snapshot,key,async()=>{},async()=>({success:true}));
    }
  });
}
