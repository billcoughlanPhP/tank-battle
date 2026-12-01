const {api,sleep,angle,diff,waypoint,setServer}=require('./common.cjs');

function createActions(grid) {
  return {
    async drive(t,target,key) {
      const destination={x:Math.floor(target.x)+0.5,y:Math.floor(target.y)+0.5};
      const p=waypoint(t,destination,grid),turn=diff(t.chassisRotation,angle(t,p));
      if(Math.abs(turn)>6)await api('/tank/rotate',{direction:turn>0?'right':'left'},key);
      if(Math.abs(turn)<25)await api('/tank/move',{direction:'forward'},key);
    },
    async fire(t,key) {
      if(t.fireCooldownRemaining<=0)return api('/tank/fire',{},key);
      return {success:false};
    },
  };
}

async function runSingleBot(createController,defaultName,args=process.argv.slice(2)) {
  if(!args[0]||args[0]==='--help') {
    console.log(`Usage: node ${require('node:path').basename(process.argv[1])} API_KEY [SERVER_URL] [NAME]`);
    console.log(`Default server: http://localhost:3001. Default registration name: ${defaultName}.`);
    if(!args[0])process.exitCode=1;
    return;
  }
  const [key,server,name=defaultName]=args;setServer(server);
  const game = await api('/game/state');
  if (game.gameId) await api('/game/register', { name }, key);
  const own=await api('/tank/status',undefined,key);
  const tankId=own.tankId||own.id;
  if(!tankId)throw new Error('Server did not identify the tank assigned to this API key.');
  let controller=createController(),lastTick=-1,announced=false;
  let round = game.round, reportedFinish = false;
  console.log(`${tankId} bot connected; waiting for a running match.`);
  while(true) {
    const state=await api('/game/state');
    if (game.gameId && state.gameId !== game.gameId) {
      console.log('The match was replaced. Use the new match key to connect again.');
      return;
    }
    if (state.round !== round) {
      round = state.round;
      controller = createController();
      lastTick = -1;
      announced = false;
      reportedFinish = false;
    }
    if (state.status === 'finished') {
      if (!reportedFinish) {
        console.log(JSON.stringify({ round, winner: state.winner, score: state.score, matchStats: state.matchStats }));
        reportedFinish = true;
      }
      if (!game.gameId || !Number.isInteger(round)) return;
      await sleep(250);
      continue;
    }
    if(state.status!=='running'){await sleep(250);continue;}
    if(state.demoMode)throw new Error('Stop demo mode before running external bots.');
    if(state.tanks.length<2||state.tanks.length>6)throw new Error('These strategies support 2-6 tanks.');
    if(!announced){console.log('Match running.');announced=true;}
    if(state.tick<lastTick)controller=createController();
    if(state.tick===lastTick){await sleep(35);continue;}lastTick=state.tick;
    const tank=state.tanks.find(t=>t.id===tankId);
    if(!tank)throw new Error(`${tankId} is not present in this match.`);
    if(tank.alive){const actions=createActions(state.grid);await controller(tank,state,key,actions.drive,actions.fire);}
    await sleep(65);
  }
}

module.exports={runSingleBot,createActions};
