const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {makeSchedule,standingsFor,leaderIds,validateOptions,parseArgs,acquireLock,updateLiveStats,runTournament,loadBots}=require('./tournament.cjs');
const {chooseOpponent,ownDeaths}=require('./opponents.cjs');
const {inferSpawn}=require('./spawn-hunter.cjs');
const scratch=()=>fs.mkdtempSync(path.join(os.tmpdir(),'tank-tournament-'));
const bots=()=>['a','b','c'].map(id=>({id,name:id.toUpperCase(),factory:()=>async()=>{}}));

test('round robin includes every pairing in both slot orders in every round',()=>{
  const fixtures=makeSchedule(bots(),2,true);
  assert.equal(fixtures.length,13);
  for(const round of [1,2])for(const first of ['a','b','c'])for(const second of ['a','b','c'])if(first!==second)
    assert.equal(fixtures.filter(f=>f.round===round&&f.botIds.join(',')===`${first},${second}`).length,1);
  assert.equal(fixtures.at(-1).stage,'free-for-all');assert.equal(fixtures.at(-1).botIds.length,3);
});

test('standings track bot identity across swaps, draws, and exclude the final',()=>{
  const player=(botId,score)=>({botId,score,stats:{kills:score,deaths:1,shotsFired:4,shotsHit:3,damageDealt:100}});
  const matches=[
    {stage:'round-robin',winnerId:'a',players:[player('a',5),player('b',1)]},
    {stage:'round-robin',winnerId:'a',players:[player('b',2),player('a',5)]},
    {stage:'round-robin',winnerId:null,players:[player('a',2),player('c',2)]},
    {stage:'free-for-all',winnerId:'c',players:[player('c',5),player('b',0),player('a',0)]},
  ];
  const rows=standingsFor(bots(),matches),a=rows.find(row=>row.id==='a');
  assert.equal(a.points,7);assert.equal(a.wins,2);assert.equal(a.draws,1);assert.equal(a.played,3);assert.equal(a.scoreFor,12);assert.equal(a.accuracy,75);
  assert.equal(rows.find(row=>row.id==='c').points,1);assert.deepEqual(leaderIds(rows),['a']);
  assert.deepEqual(leaderIds(standingsFor(bots(),[])),['a','b','c']);
});

test('CLI rejects invalid settings and preserves the optional final flag',()=>{
  assert.equal(validateOptions(parseArgs(['--rounds','2','--final-ffa','--duration','30'])).finalFfa,true);
  assert.equal(validateOptions({}).finalFfa,false);
  for(const options of [{duration:0},{duration:29},{rounds:0},{rounds:1.5},{scoreLimit:100},{gridSize:'huge'},{server:'http://user:secret@localhost:3001'}])assert.throws(()=>validateOptions(options));
  assert.throws(()=>parseArgs(['--rounds']));assert.throws(()=>parseArgs(['--bad']));
  assert.equal(loadBots().length,3);assert.throws(()=>loadBots(undefined,'counter,counter'));assert.throws(()=>loadBots(undefined,'missing,cover'));
});

test('server lock prevents concurrent runners and is released for later runs',()=>{
  const root=scratch(),release=acquireLock('http://localhost:3001','first',root);
  assert.throws(()=>acquireLock('http://localhost:3001','second',root),/already owns/);
  release();const next=acquireLock('http://localhost:3001','second',root);next();
});

test('live statistics deduplicate events and count own deaths independently of opponent kills',()=>{
  const live={tank1:{deaths:0,kills:0,damageDealt:0,powerUpsCollected:0},tank2:{deaths:0,kills:0,damageDealt:0,powerUpsCollected:0}},seen=new Set();
  const state={events:[{type:'kill',tick:1,data:{killer:'tank2',victim:'tank1'}},{type:'hit',tick:1,data:{shooter:'tank2',damage:25}},{type:'powerup',tick:2,data:{action:'collect',tankId:'tank1'}}]};
  updateLiveStats(state,live,seen);updateLiveStats(state,live,seen);
  assert.equal(live.tank1.deaths,1);assert.equal(live.tank2.kills,1);assert.equal(live.tank2.damageDealt,25);assert.equal(live.tank1.powerUpsCollected,1);
  assert.equal(ownDeaths({id:'tank1'},{matchStats:live,score:{tank2:5,tank3:10}}),1);
});

test('FFA targeting ignores dead opponents and spawn inference handles all six slots',()=>{
  const self={id:'tank2',x:1,y:1,alive:true,hp:100},dead={id:'tank1',x:2,y:1,alive:false,hp:0},living={id:'tank3',x:5,y:1,alive:true,hp:25};
  assert.equal(chooseOpponent(self,{tanks:[dead,self,living],grid:{}},()=>true).id,'tank3');
  const state={grid:{width:30,height:30},tanks:Array.from({length:6},(_,index)=>({id:`tank${index+1}`}))};
  assert.deepEqual(inferSpawn('tank3',state),{x:27,y:3,heading:225,source:'map spawn rules'});
  assert.deepEqual(inferSpawn('tank6',state),{x:15,y:27,heading:0,source:'map spawn rules'});
});

function fakeServer() {
  const registered=new Map();let slots=[{index:0,botId:null},{index:1,botId:null}],config={},current=null,reads=0,started=0,stopped=0,largest=0;
  const grid={width:8,height:8,cells:Array.from({length:8},()=>Array(8).fill(0)),elevation:Array.from({length:8},()=>Array(8).fill(1)),powerUps:[]};
  let idle={status:'waiting',demoMode:false,tanks:[]};
  const api=async(route,body,key)=>{
    if(route==='/game/state') {
      if(!current)return idle;
      if(current.status==='running') {
        current.tick=reads++;
        if(reads>3) {
          current.status='finished';current.timeRemaining=0;
          const draw=started===3;
          const winningIndex=started===2?1:0;
          current.winner=draw?null:`tank${winningIndex+1}`;
          current.score=Object.fromEntries(current.tanks.map((tank,index)=>[tank.id,draw?2:index===winningIndex?5:1]));
          current.matchStats=Object.fromEntries(current.tanks.map(tank=>[tank.id,{kills:current.score[tank.id],deaths:1,damageDealt:100,shotsFired:4,shotsHit:4,powerUpsCollected:1}]));
        }
      }
      return structuredClone(current);
    }
    if(route==='/bot/register') {
      const id=`registered-${registered.size+1}`,apiKey=`private-token-${registered.size+1}`;
      registered.set(id,{id,name:body.name,apiKey,status:'online'});return {botId:id,apiKey};
    }
    if(route==='/bot/heartbeat') {
      const bot=[...registered.values()].find(bot=>bot.apiKey===key);assert.ok(bot);bot.status='online';return {success:true};
    }
    if(route==='/lobby')return {slots:structuredClone(slots)};
    if(route==='/lobby/assign'){slots[body.slotIndex].botId=body.botId;return {slots:structuredClone(slots)};}
    if(route==='/lobby/slot/add'){slots.push({index:slots.length,botId:null});return {slots:structuredClone(slots)};}
    if(route==='/lobby/slot/remove'){slots.splice(body.slotIndex,1);return {slots:structuredClone(slots)};}
    if(route==='/lobby/config'){config=body;return {config};}
    if(route==='/lobby/start') {
      assert.notEqual(current?.status,'running','overlapping matches');
      const assigned=slots.map(slot=>registered.get(slot.botId));assert.ok(assigned.every(bot=>bot?.status==='online'));
      largest=Math.max(largest,assigned.length);started++;reads=0;
      const tanks=assigned.map((bot,index)=>({id:`tank${index+1}`,name:bot.name,x:index+1.5,y:index+1.5,hp:100,alive:true,chassisRotation:0,turretRotation:0,fireCooldownRemaining:0,effects:{}}));
      current={status:'running',demoMode:false,tick:0,timeRemaining:config.timeLimit,tanks,grid,score:Object.fromEntries(tanks.map(tank=>[tank.id,0])),events:[]};
      for(const bot of assigned)bot.status='in_game';
      return {tanks:tanks.map(tank=>({tankId:tank.id,botName:tank.name}))};
    }
    if(route==='/game/stop'){stopped++;current.status='stopped';return {success:true};}
    throw new Error(`Unexpected test route: ${route}`);
  };
  return {api,get started(){return started;},get stopped(){return stopped;},get largest(){return largest;},setIdle(state){idle=state;}};
}

const settings=(participants=bots())=>({participants,duration:30,scoreLimit:5,finalFfa:true,output:scratch(),publishRoot:scratch(),lockRoot:scratch(),runId:'test-'+Math.random().toString(16).slice(2),server:'http://localhost:31991'});
const dependencies=server=>({api:server.api,sleep:async()=>{},log:()=>{}});

test('full sequential tournament swaps players, runs all-bot final, and persists secret-free results',async()=>{
  const server=fakeServer(),options=settings(),result=await runTournament(options,dependencies(server));
  assert.equal(server.started,7);assert.equal(server.largest,3);assert.equal(result.report.matches.length,7);assert.equal(result.report.status,'complete');
  assert.deepEqual(result.report.matches[0].players.map(player=>player.botId),['a','b']);
  assert.deepEqual(result.report.matches[1].players.map(player=>player.botId),['b','a']);
  assert.ok(result.report.standings.every(row=>row.played===4));
  assert.deepEqual(result.report.final.players.map(player=>player.botId),result.report.standings.map(row=>row.id));
  assert.equal(result.report.championIds[0],result.report.final.winnerId);
  const saved=fs.readFileSync(result.file,'utf8');assert.ok(!saved.includes('private-token'));assert.ok(!saved.includes('apiKey'));
  assert.equal(JSON.parse(saved).matches.length,7);
  const published=JSON.parse(fs.readFileSync(path.join(options.publishRoot,result.report.id,'tournament.json'),'utf8'));
  assert.equal(published.matches.length,7);assert.equal(published.status,'complete');
  assert.ok(!JSON.stringify(published).includes('private-token'));
  assert.ok(!Object.hasOwn(published.matches[0],'map'));
});

test('round-robin-only option finishes without a final',async()=>{
  const server=fakeServer(),result=await runTournament({...settings(),finalFfa:false},dependencies(server));
  assert.equal(server.started,6);assert.equal(result.report.final,null);assert.deepEqual(result.report.championIds,result.report.roundRobinLeaderIds);
});

test('bot failure preserves completed matches, pauses the owned game, and releases its lock',async()=>{
  const server=fakeServer(),roster=bots();let calls=0;
  roster[0].factory=()=>{if(++calls===3)throw new Error('Test bot failed');return async()=>{};};
  const options=settings(roster);
  await assert.rejects(runTournament(options,dependencies(server)),/Test bot failed/);
  assert.equal(server.stopped,1);
  const saved=JSON.parse(fs.readFileSync(path.join(options.output,'tournament.json'),'utf8'));
  assert.equal(saved.status,'failed');assert.equal(saved.matches.length,2);assert.equal(saved.currentMatch.status,'failed');
  const release=acquireLock(options.server,'after-failure',options.lockRoot);release();
});

test('Ctrl+C signal pauses the match and records interruption',async()=>{
  const server=fakeServer(),abort=new AbortController(),roster=bots();
  roster[0].factory=()=>async()=>abort.abort();
  const options=settings(roster);
  await assert.rejects(runTournament(options,{...dependencies(server),signal:abort.signal}),/interrupted/);
  assert.equal(server.stopped,1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(options.output,'tournament.json'),'utf8')).status,'interrupted');
});

test('refuses to replace a running or paused game, and dry run makes no API requests',async()=>{
  for(const status of ['running','stopped']) {
    const server=fakeServer();server.setIdle({status,tanks:[]});
    await assert.rejects(runTournament(settings(),dependencies(server)),/active\/paused/);assert.equal(server.started,0);
  }
  let requests=0;
  const result=await runTournament({...settings(),dryRun:true},{api:async()=>requests++,log:()=>{}});
  assert.equal(requests,0);assert.equal(result.schedule.length,7);
});
