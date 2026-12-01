const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const common=require('./common.cjs');
const {createActions}=require('./runner.cjs');
const {adminAction,localPort}=require('../../server/admin.cjs');

const DEFAULTS={server:'http://localhost:3001',rounds:1,finalFfa:false,duration:180,scoreLimit:5,gridSize:'medium',verbose:false};

function validateOptions(options={}) {
  const result={...DEFAULTS,...options};
  const url=new URL(result.server);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw new Error('Use an HTTP(S) server URL without credentials, query or fragment.');
  result.server=url.href.replace(/\/$/,'');
  for(const [key,min,max]of [['rounds',1,100],['duration',30,3600],['scoreLimit',1,99]])
    if(!Number.isInteger(result[key])||result[key]<min||result[key]>max)throw new Error(`${key} must be an integer from ${min} to ${max}.`);
  if(!['small','medium','large'].includes(result.gridSize))throw new Error('gridSize must be small, medium or large.');
  if(typeof result.finalFfa!=='boolean')throw new Error('finalFfa must be a boolean.');
  return result;
}

function loadBots(configPath=path.join(__dirname,'bots.json'),selected=null) {
  const absolute=path.resolve(configPath),manifest=JSON.parse(fs.readFileSync(absolute,'utf8'));
  if(!Array.isArray(manifest.bots))throw new Error('Bot config must contain a bots array.');
  const ids=new Set();
  const available=manifest.bots.map(bot=>{
    if(!bot||typeof bot.id!=='string'||!/^[-a-z0-9_]+$/i.test(bot.id)||ids.has(bot.id))throw new Error('Bot IDs must be unique letters, digits, underscores or hyphens.');
    ids.add(bot.id);
    if(typeof bot.name!=='string'||!bot.name.trim()||typeof bot.module!=='string'||typeof bot.factory!=='string')throw new Error(`Invalid bot config: ${bot.id}`);
    const modulePath=path.resolve(path.dirname(absolute),bot.module);
    const factory=require(modulePath)[bot.factory];
    if(typeof factory!=='function')throw new Error(`Missing controller factory ${bot.factory} for ${bot.id}.`);
    return {id:bot.id,name:bot.name,module:bot.module,factory};
  });
  const wanted=selected?selected.split(',').map(id=>id.trim()).filter(Boolean):available.map(bot=>bot.id);
  if(new Set(wanted).size!==wanted.length)throw new Error('Do not select the same bot twice.');
  const bots=wanted.map(id=>{const bot=available.find(bot=>bot.id===id);if(!bot)throw new Error(`Unknown bot: ${id}`);return bot;});
  if(bots.length<2||bots.length>6)throw new Error('Select 2–6 bots.');
  return bots;
}

function makeSchedule(bots,rounds=1,finalFfa=false) {
  const schedule=[];
  for(let round=1;round<=rounds;round++)for(let i=0;i<bots.length;i++)for(let j=i+1;j<bots.length;j++) {
    for(const [leg,botIds]of [[1,[bots[i].id,bots[j].id]],[2,[bots[j].id,bots[i].id]]])
      schedule.push({number:schedule.length+1,stage:'round-robin',round,leg,botIds});
  }
  if(finalFfa)schedule.push({number:schedule.length+1,stage:'free-for-all',round:null,leg:null,botIds:bots.map(bot=>bot.id),seededFromStandings:true});
  return schedule;
}

function standingsFor(bots,matches) {
  const rows=new Map(bots.map(bot=>[bot.id,{id:bot.id,name:bot.name,played:0,wins:0,draws:0,losses:0,points:0,kills:0,deaths:0,scoreFor:0,scoreAgainst:0,damage:0,shotsFired:0,shotsHit:0,powerUps:0}]));
  for(const match of matches.filter(match=>match.stage==='round-robin'))for(const player of match.players) {
    const row=rows.get(player.botId),stats=player.stats||{};
    if(!row)throw new Error(`Unknown bot in result: ${player.botId}`);
    row.played++;
    if(!match.winnerId){row.draws++;row.points++;}
    else if(match.winnerId===player.botId){row.wins++;row.points+=3;}
    else row.losses++;
    row.scoreFor+=player.score;
    row.scoreAgainst+=match.players.filter(other=>other.botId!==player.botId).reduce((sum,other)=>sum+other.score,0);
    row.kills+=stats.kills||0;row.deaths+=stats.deaths||0;row.damage+=stats.damageDealt||0;
    row.shotsFired+=stats.shotsFired||0;row.shotsHit+=stats.shotsHit||0;row.powerUps+=stats.powerUpsCollected||0;
  }
  return [...rows.values()].map(row=>({...row,scoreDifference:row.scoreFor-row.scoreAgainst,accuracy:row.shotsFired?+(row.shotsHit/row.shotsFired*100).toFixed(1):null}))
    .sort((a,b)=>b.points-a.points||b.wins-a.wins||b.scoreDifference-a.scoreDifference||b.damage-a.damage||a.id.localeCompare(b.id));
}

function leaderIds(standings) {
  const first=standings[0];
  return first?standings.filter(row=>row.points===first.points&&row.wins===first.wins&&row.scoreDifference===first.scoreDifference&&row.damage===first.damage).map(row=>row.id):[];
}

function saveReport(directory,report,publishRoot=path.join(__dirname,'tournaments')) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,159}$/.test(report.id))throw new Error('Invalid tournament report ID.');
  fs.mkdirSync(directory,{recursive:true});
  const file=path.join(directory,'tournament.json'),temporary=file+'.tmp';
  fs.writeFileSync(temporary,JSON.stringify(report,null,2));fs.renameSync(temporary,file);
  // Publish custom --output runs as well, so the viewer always discovers them.
  const published=path.resolve(publishRoot,report.id,'tournament.json');
  if(published!==path.resolve(file)) {
    fs.mkdirSync(path.dirname(published),{recursive:true});
    const view={...report,matches:report.matches.map(({map,...match})=>match)};
    if(report.final){const {map,...final}=report.final;view.final=final;}
    fs.writeFileSync(published+'.tmp',JSON.stringify(view,null,2));fs.renameSync(published+'.tmp',published);
  }
  return file;
}

function acquireLock(server,runId,lockRoot=path.join(__dirname,'tournaments','.locks')) {
  fs.mkdirSync(lockRoot,{recursive:true});
  const file=path.join(lockRoot,crypto.createHash('sha256').update(server).digest('hex').slice(0,20)+'.lock');
  if(fs.existsSync(file)) {
    let previous;try{previous=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw new Error(`Unrecognized tournament lock; inspect ${file}`);}
    let alive=true;try{process.kill(previous.pid,0);}catch(error){if(error.code==='ESRCH')alive=false;}
    if(alive)throw new Error(`A tournament runner already owns this server (PID ${previous.pid}).`);
    fs.unlinkSync(file);
  }
  const fd=fs.openSync(file,'wx');
  try{fs.writeFileSync(fd,JSON.stringify({pid:process.pid,runId,server}));}finally{fs.closeSync(fd);}
  return ()=>{if(fs.existsSync(file)&&JSON.parse(fs.readFileSync(file,'utf8')).runId===runId)fs.unlinkSync(file);};
}

function updateLiveStats(state,live,seen) {
  for(const event of state.events||[]) {
    const id=JSON.stringify(event);if(seen.has(id))continue;seen.add(id);
    const data=event.data||{};
    if(event.type==='kill'&&live[data.victim])live[data.victim].deaths++;
    if(event.type==='kill'&&live[data.killer])live[data.killer].kills++;
    if(event.type==='hit'&&!data.blocked&&live[data.shooter])live[data.shooter].damageDealt+=data.damage||0;
    if(event.type==='powerup'&&data.action==='collect'&&live[data.tankId])live[data.tankId].powerUpsCollected++;
  }
}

function isOwnedMatch(state,players) {
  return state.tanks?.length===players.length&&players.every(player=>state.tanks.some(tank=>tank.id===player.tankId&&tank.name===player.serverName));
}

async function runTournament(input={},dependencies={}) {
  const options=validateOptions(input),bots=options.participants||loadBots(options.config,options.bots);
  if(bots.length<2||bots.length>6||new Set(bots.map(bot=>bot.id)).size!==bots.length)throw new Error('Tournament requires 2–6 unique bots.');
  const api=dependencies.api||common.api,sleep=dependencies.sleep||common.sleep,now=dependencies.now||Date.now,log=dependencies.log||console.log;
  const signal=dependencies.signal;
  const checkAbort=()=>{if(signal?.aborted){const error=new Error('Tournament interrupted.');error.name='AbortError';throw error;}};
  const runId=options.runId||new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomBytes(3).toString('hex');
  const directory=path.resolve(options.output||path.join(__dirname,'tournaments',runId));
  const schedule=makeSchedule(bots,options.rounds,options.finalFfa);
  if(options.dryRun){log(JSON.stringify({bots:bots.map(({id,name})=>({id,name})),schedule,matches:schedule.length},null,2));return {schedule};}
  const organizerPort=dependencies.api?undefined:localPort(options.server);
  if(!dependencies.api&&!process.env.TANK_BATTLE_ADMIN_TOKEN)throw new Error('Set TANK_BATTLE_ADMIN_TOKEN before running a tournament.');
  common.setServer(options.server);
  const release=acquireLock(options.server,runId,options.lockRoot);
  let ownedPlayers=null,report=null;
  const registry=new Map();
  try {
    checkAbort();
    const current=await api('/game/state');
    if(current.status==='running'||current.status==='stopped'||current.demoMode)throw new Error('Finish the active/paused match or stop demo mode before starting a tournament.');
    report={version:1,id:runId,status:'running',startedAt:new Date().toISOString(),server:options.server,
      config:{rounds:options.rounds,duration:options.duration,scoreLimit:options.scoreLimit,gridSize:options.gridSize,finalFfa:options.finalFfa,scoring:{win:3,draw:1,loss:0},tieBreakers:['points','wins','scoreDifference','damage']},
      bots:bots.map(({id,name,module})=>({id,name,module})),schedule,matches:[],standings:standingsFor(bots,[]),currentMatch:null,final:null};
    saveReport(directory,report,options.publishRoot);
    for(let i=0;i<bots.length;i++) {
      checkAbort();const bot=bots[i];
      const serverName=`${bot.name.slice(0,7)} ${i+1}${runId.slice(-6)}`;
      const registered=await api('/bot/register',{name:serverName});
      registry.set(bot.id,{...bot,serverName,botId:registered.botId,apiKey:registered.apiKey});
    }
    const heartbeat=async()=>{for(const bot of registry.values())await api('/bot/heartbeat',{},bot.apiKey);};
    for(const entry of schedule) {
      checkAbort();
      if(entry.stage==='free-for-all')entry.botIds=report.standings.map(row=>row.id);
      const lineup=entry.botIds.map(id=>registry.get(id));
      report.currentMatch={...entry,status:'preparing'};saveReport(directory,report,options.publishRoot);
      log(`Match ${entry.number}/${schedule.length} [${entry.stage}]: ${lineup.map(bot=>bot.name).join(' vs ')}`);
      let lobby=await api('/lobby');
      for(const slot of lobby.slots)await api('/lobby/assign',{slotIndex:slot.index,botId:null});
      while(lobby.slots.length>lineup.length)lobby=await api('/lobby/slot/remove',{slotIndex:lobby.slots.length-1});
      while(lobby.slots.length<lineup.length)lobby=await api('/lobby/slot/add',{});
      await heartbeat();
      for(let slot=0;slot<lineup.length;slot++)await api('/lobby/assign',{slotIndex:slot,botId:lineup[slot].botId});
      await api('/lobby/config',{timeLimit:options.duration,scoreLimit:options.scoreLimit,gridSize:options.gridSize});
      checkAbort();
      const started=dependencies.api?await api('/lobby/start',{}):await adminAction('lobby',organizerPort);
      const players=lineup.map((bot,slot)=>({botId:bot.id,name:bot.name,serverName:bot.serverName,slot,tankId:`tank${slot+1}`}));
      // Record ownership immediately, so a later validation/controller failure can pause this match.
      ownedPlayers=players;
      if(started.tanks&&!players.every(player=>started.tanks.some(tank=>tank.tankId===player.tankId&&tank.botName===player.serverName)))throw new Error('Server assigned unexpected tournament players.');
      const controllers=new Map(lineup.map((bot,slot)=>{
        const controller=bot.factory({log:options.verbose?message=>log(`[${bot.name}] ${message}`):()=>{}});
        if(typeof controller!=='function')throw new Error(`Bot factory ${bot.id} did not return a controller.`);
        return [`tank${slot+1}`,controller];
      }));
      const live=Object.fromEntries(players.map(player=>[player.tankId,{deaths:0,kills:0,damageDealt:0,powerUpsCollected:0}])),seen=new Set();
      const startedAt=now();let lastTick=-1,lastHeartbeat=now(),pausedSince=null,pausedMs=0,map=null,finalState;
      report.currentMatch={...entry,status:'running',players};saveReport(directory,report,options.publishRoot);
      while(true) {
        checkAbort();const state=await api('/game/state');
        if(!isOwnedMatch(state,players))throw new Error('The active game was replaced outside this tournament.');
        if(!map)map={width:state.grid.width,height:state.grid.height,cells:state.grid.cells,elevation:state.grid.elevation};
        if(state.status==='finished'){finalState=state;break;}
        if(state.status==='stopped') {
          if(pausedSince===null){pausedSince=now();log('Match paused; waiting for resume.');}
          if(now()-lastHeartbeat>=3000){await heartbeat();lastHeartbeat=now();}
          await sleep(250);continue;
        }
        if(state.status!=='running')throw new Error(`Unexpected match status: ${state.status}`);
        if(pausedSince!==null){pausedMs+=now()-pausedSince;pausedSince=null;}
        if(now()-startedAt-pausedMs>(options.duration+60)*1000)throw new Error('Match exceeded its duration and grace period.');
        if(now()-lastHeartbeat>=3000){await heartbeat();lastHeartbeat=now();}
        if(state.tick<lastTick)throw new Error('Game tick reset during the match.');
        if(state.tick===lastTick){await sleep(35);continue;}lastTick=state.tick;
        updateLiveStats(state,live,seen);state.matchStats=live;
        const actions=createActions(state.grid);
        // All settle before failure handling; never leave commands running into the next match.
        const actionsResult=await Promise.allSettled(players.map(async(player,index)=>{
          const tank=state.tanks.find(tank=>tank.id===player.tankId);
          if(tank.alive)await controllers.get(player.tankId)(tank,state,lineup[index].apiKey,actions.drive,actions.fire);
        }));
        const failure=actionsResult.find(result=>result.status==='rejected');if(failure)throw failure.reason;
        await sleep(65);
      }
      const winnerPlayer=players.find(player=>player.tankId===finalState.winner);
      if(finalState.winner&&!winnerPlayer)throw new Error('Server returned an unknown winner.');
      const match={...entry,endedAt:new Date().toISOString(),durationSeconds:+(options.duration-finalState.timeRemaining).toFixed(1),
        winnerId:winnerPlayer?.botId||null,mapHash:crypto.createHash('sha256').update(JSON.stringify(map)).digest('hex').slice(0,16),map,
        players:players.map(player=>({...player,score:finalState.score[player.tankId]||0,stats:finalState.matchStats?.[player.tankId]||{},metrics:controllers.get(player.tankId).metrics||{}}))};
      ownedPlayers=null;report.matches.push(match);report.standings=standingsFor(bots,report.matches);report.currentMatch=null;
      if(entry.stage==='free-for-all')report.final=match;
      saveReport(directory,report,options.publishRoot);
      log(`${match.players.map(player=>`${player.name} ${player.score}`).join(' — ')}; ${winnerPlayer?winnerPlayer.name+' wins':'draw'}`);
      log(report.standings.map((row,index)=>`${index+1}. ${row.name}: ${row.points} pts, ${row.wins}W/${row.draws}D/${row.losses}L, ${row.scoreFor}-${row.scoreAgainst}`).join('\n'));
    }
    report.status='complete';report.endedAt=new Date().toISOString();report.roundRobinLeaderIds=leaderIds(report.standings);
    report.championIds=options.finalFfa?(report.final.winnerId?[report.final.winnerId]:[]):report.roundRobinLeaderIds;
    const file=saveReport(directory,report,options.publishRoot);log(`Tournament complete. Report: ${file}`);return {report,file};
  } catch(error) {
    if(ownedPlayers) {
      try{const current=await api('/game/state');if(current.status==='running'&&isOwnedMatch(current,ownedPlayers))await api('/game/stop',{});}catch{}
    }
    if(report){report.status=error.name==='AbortError'?'interrupted':'failed';if(report.currentMatch)report.currentMatch.status=report.status;report.error=error.message;report.endedAt=new Date().toISOString();saveReport(directory,report,options.publishRoot);}
    throw error;
  } finally {release();}
}

function parseArgs(args) {
  const options={},flags={'--server':'server','--rounds':'rounds','--duration':'duration','--score-limit':'scoreLimit','--grid-size':'gridSize','--output':'output','--config':'config','--bots':'bots'};
  for(let i=0;i<args.length;i++) {
    const arg=args[i];
    if(arg==='--final-ffa')options.finalFfa=true;
    else if(arg==='--dry-run')options.dryRun=true;
    else if(arg==='--verbose')options.verbose=true;
    else if(arg==='--help')options.help=true;
    else if(flags[arg]) {
      const value=args[++i];if(!value||value.startsWith('--'))throw new Error(`Missing value for ${arg}`);
      options[flags[arg]]=['rounds','duration','scoreLimit'].includes(flags[arg])?Number(value):value;
    } else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

const HELP=`Usage: node tournament.cjs [options]
  --final-ffa               Add a final battle with every selected bot
  --rounds N                Repeats of every pairing in both spawn orders (default 1)
  --duration SECONDS        Match time limit, 30–3600 (default 180)
  --score-limit N           Kills to win, 1–99 (default 5)
  --grid-size SIZE          small, medium or large (default medium)
  --bots IDS                Comma-separated IDs from bots.json (default all)
  --config PATH             Alternative bot manifest
  --server URL              Default http://localhost:3001
  --output DIRECTORY        Report directory (default tournaments/<run-id>)
  --dry-run                 Print fixtures without contacting the server
  --verbose                 Include individual bot decisions
  --help                    Show this help
One round with the three supplied bots is six duels, plus one optional final.
The final winner is champion; round-robin points remain separate. Ctrl+C pauses
only this runner's active match and preserves all completed results.`;

module.exports={validateOptions,loadBots,makeSchedule,standingsFor,leaderIds,saveReport,acquireLock,updateLiveStats,isOwnedMatch,runTournament,parseArgs};
if(require.main===module) {
  const abort=new AbortController();const interrupt=()=>abort.abort();process.once('SIGINT',interrupt);process.once('SIGTERM',interrupt);
  (async()=>{const options=parseArgs(process.argv.slice(2));if(options.help)console.log(HELP);else await runTournament(options,{signal:abort.signal});})()
    .catch(error=>{console.error(error.message);process.exitCode=error.name==='AbortError'?130:1;})
    .finally(()=>{process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);});
}
