const {api,sleep,setServer}=require('./common.cjs');
const {createActions}=require('./runner.cjs');
const {createCounterTank}=require('./tank1-counter.cjs');
const {createTacticalTank}=require('./tank2-cover.cjs');
const {adminAction,localPort}=require('../../server/admin.cjs');

async function playMatch(server='http://localhost:3001',options={}) {
  setServer(server);
  const organizerPort = localPort(server);
  if (!process.env.TANK_BATTLE_ADMIN_TOKEN) throw Error('Set TANK_BATTLE_ADMIN_TOKEN before running a match.');
  const created=await api('/game/new',{});
  const keys={tank1:created.tank1.apiKey,tank2:created.tank2.apiKey};
  const controllers={tank1:createCounterTank(),tank2:(options.tank2Factory||createTacticalTank)()};
  console.log(options.description||'New match: Tank 1 counter strategy versus Tank 2 cover strategy.');
  await Promise.all([
    api('/game/register', { name: 'Counter' }, keys.tank1),
    api('/game/register', { name: options.tank2Name || 'Cover' }, keys.tank2),
  ]);
  await adminAction('start', organizerPort);
  let lastTick=-1,lastReport=-100,lastScore='';
  while(true) {
    const state=await api('/game/state');
    if(state.status==='finished') {
      const result={winner:state.winner,score:state.score,timeRemaining:state.timeRemaining,matchStats:state.matchStats,counterMetrics:controllers.tank1.metrics,tank2Metrics:controllers.tank2.metrics};
      if(!options.tank2Factory)result.coverMetrics=controllers.tank2.metrics;
      console.log('RESULT '+JSON.stringify(result));return result;
    }
    if(state.status!=='running'){await sleep(250);continue;}
    if(state.tick===lastTick){await sleep(35);continue;}lastTick=state.tick;
    if(state.tick-lastReport>=100||JSON.stringify(state.score)!==lastScore) {
      console.log(JSON.stringify({timeRemaining:Math.round(state.timeRemaining),score:state.score}));
      lastReport=state.tick;lastScore=JSON.stringify(state.score);
    }
    const actions=createActions(state.grid);
    await Promise.all(state.tanks.map(async tank=>{
      if(tank.alive)await controllers[tank.id](tank,state,keys[tank.id],actions.drive,actions.fire);
    }));
    await sleep(65);
  }
}

module.exports={playMatch};
if(require.main===module) {
  if(process.argv[2]==='--help')console.log('Usage: node play-match.cjs [SERVER_URL]\nCreates a new game and controls both tanks until the match finishes.');
  else playMatch(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
}
