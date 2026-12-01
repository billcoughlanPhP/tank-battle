const {api,angle,diff,clear,clearWalk,waypoint}=require('./common.cjs');
const {opponents,chooseOpponent,threatens,ownDeaths:deathCount}=require('./opponents.cjs');

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const elevation=(p,g)=>g.elevation[Math.floor(p.y)]?.[Math.floor(p.x)]??0;

function firingLane(a,b,g) {
  if(!clear(a,b,g))return false;
  const steps=Math.ceil(distance(a,b)*12),height=elevation(a,g);
  for(let i=1;i<=steps;i++) {
    const p={x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps};
    if(elevation(p,g)>height)return false;
  }
  return true;
}

function inferSpawn(enemyId,state) {
  const g=state.grid,index=state.tanks.findIndex(t=>t.id===enemyId);
  // Mirrors Grid.getSpawnPositionsForPlayers, including non-default map sizes.
  const spawns=[{x:3,y:3,heading:135},{x:g.width-3,y:g.height-3,heading:315},{x:g.width-3,y:3,heading:225},{x:3,y:g.height-3,heading:45},{x:Math.floor(g.width/2),y:3,heading:180},{x:Math.floor(g.width/2),y:g.height-3,heading:0}];
  if(index<0||index>=spawns.length)throw new Error('Spawn hunter supports 2-6 tanks.');
  return {...spawns[index],source:'map spawn rules'};
}

function routes(t,g,enemy=null,others=enemy?[enemy]:[]) {
  const start=Math.floor(t.y)*g.width+Math.floor(t.x);
  const costs=new Map([[start,0]]),previous=new Map(),visited=new Set();
  const exposed=new Set();
  if(others.some(other=>other.alive))for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++) {
    const p={x:x+0.5,y:y+0.5};
    if(g.cells[y][x]===0&&others.some(other=>threatens(other,p,g,firingLane)))exposed.add(y*g.width+x);
  }
  while(true) {
    let id=null,best=Infinity;
    for(const [candidate,cost]of costs)if(!visited.has(candidate)&&cost<best){id=candidate;best=cost;}
    if(id===null)break;visited.add(id);
    const x=id%g.width,y=Math.floor(id/g.width);
    for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx=x+dx,ny=y+dy,next=ny*g.width+nx;
      if(nx<0||ny<0||nx>=g.width||ny>=g.height||g.cells[ny][nx]===1)continue;
      const cost=best+1+(exposed.has(next)?(t.hp<=50?7:3):0);
      if(cost<(costs.get(next)??Infinity)){costs.set(next,cost);previous.set(next,id);}
    }
  }
  return {costs,previous,exposed};
}

function nearbyCover(camp,threat,g) {
  for(let y=Math.max(0,Math.floor(camp.y)-3);y<Math.min(g.height,Math.floor(camp.y)+4);y++)
    for(let x=Math.max(0,Math.floor(camp.x)-3);x<Math.min(g.width,Math.floor(camp.x)+4);x++) {
      const p={x:x+0.5,y:y+0.5};
      if(g.cells[y][x]===0&&distance(camp,p)<=3&&!firingLane(threat,p,g)&&clearWalk(camp,p,g))return true;
    }
  return false;
}

function selectCamp(t,spawn,g) {
  const {costs}=routes(t,g);
  let best=null,bestCost=Infinity;
  for(const [id,travel]of costs) {
    const p={x:id%g.width+0.5,y:Math.floor(id/g.width)+0.5};
    const range=distance(p,spawn);
    if(range<5||range>12||!firingLane(p,spawn,g))continue;
    const facingSpawn=Math.abs(diff(spawn.heading,angle(spawn,p)))<35;
    const returnFire=firingLane(spawn,p,g);
    const cost=travel*0.55+Math.abs(range-8)*0.6-elevation(p,g)*3+(facingSpawn?6:0)+(returnFire?3:0)-(nearbyCover(p,spawn,g)?9:0);
    if(cost<bestCost){best=p;bestCost=cost;}
  }
  return best;
}

function selectCover(t,threat,g,camp=null,plan=routes(t,g,threat),others=[]) {
  let best=null,bestCost=Infinity;
  for(const [id,travel]of plan.costs) {
    const p={x:id%g.width+0.5,y:Math.floor(id/g.width)+0.5};
    if(distance(t,p)>9||camp&&distance(camp,p)>5||firingLane(threat,p,g)||others.some(other=>threatens(other,p,g,firingLane)))continue;
    const exits=[[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dy])=>{
      const x=Math.floor(p.x)+dx,y=Math.floor(p.y)+dy;
      return x>=0&&y>=0&&x<g.width&&y<g.height&&g.cells[y][x]===0;
    }).length;
    if(exits<2)continue;
    const cost=travel+(camp?distance(camp,p)*0.5:0)-elevation(p,g);
    if(cost<bestCost){best=p;bestCost=cost;}
  }
  return best;
}

function createSpawnHunter({log=console.log}={}) {
  let targetId=null;
  let spawn=null,camp=null,wasAlive=null,lastMode='',lastPlan=-999,lastOwnDeath=0,lastSpawnEvent=-1;
  let hiding=null,hideUntil=0,deathTick=null,previousHp=null,routePlan=null,routeTick=-999;
  const metrics={shots:0,confirmedSpawns:0,spawnReactions:[],coverRetreatTicks:0,hiddenWaitTicks:0,healthTripTicks:0,shotsFromCover:0},history=[];
  let firstSeenAliveTick=null;
  const control=async(t,state,key,_drive,fire)=>{
    const enemy=chooseOpponent(t,state,firingLane,targetId),g=state.grid,others=opponents(t,state);
    if(!enemy||state.tanks.length<2||state.tanks.length>6)throw new Error('Spawn hunter requires 2-6 tanks.');
    if(targetId!==enemy.id){spawn=null;camp=null;hiding=null;wasAlive=null;deathTick=null;routePlan=null;firstSeenAliveTick=null;lastSpawnEvent=-1;targetId=enemy.id;}
    if(!spawn)spawn=inferSpawn(enemy.id,state);
    const spawnEvent=(state.events||[]).find(e=>e.type==='spawn'&&e.data?.tank===enemy.id&&e.tick>lastSpawnEvent);
    const appeared=enemy.alive&&(wasAlive===false||!!spawnEvent||state.tick<=1&&wasAlive===null);
    if(appeared) {
      const heading=spawn.heading;
      spawn={x:enemy.x,y:enemy.y,heading,source:'observed spawn'};
      if(spawnEvent)lastSpawnEvent=spawnEvent.tick;
      camp=null;metrics.confirmedSpawns++;firstSeenAliveTick=state.tick;
      log(`Spawn hunter confirmed ${enemy.id} spawn at ${spawn.x.toFixed(1)},${spawn.y.toFixed(1)}.`);
    }
    if(!enemy.alive) {
      firstSeenAliveTick=null;
      if(wasAlive!==false)deathTick=state.tick;
    } else if(appeared)deathTick=null;
    wasAlive=enemy.alive;
    const ownDeaths=deathCount(t,state);
    if(ownDeaths!==lastOwnDeath){camp=null;hiding=null;hideUntil=0;routePlan=null;lastOwnDeath=ownDeaths;}
    const canShoot=enemy.alive&&distance(t,enemy)<14&&firingLane(t,enemy,g);
    const exposed=others.some(other=>threatens(other,t,g,firingLane));
    const damaged=previousHp!==null&&t.hp<previousHp;previousHp=t.hp;
    // Track live enemies in range; otherwise pre-aim at the spawn, including while dead.
    const aimPoint=canShoot?enemy:spawn,aim=angle(t,aimPoint);
    await api('/tank/turret',{angle:aim},key);
    const tolerance=Math.min(2,Math.atan2(0.32,Math.max(distance(t,aimPoint),1))*180/Math.PI);
    const aligned=Math.abs(diff((t.chassisRotation+t.turretRotation)%360,aim))<tolerance;
    let fired=false;
    if(canShoot&&aligned&&t.fireCooldownRemaining<=0) {
      const result=await fire(t,key);
      if(result?.success!==false) {
        fired=true;metrics.shots++;if(!exposed)metrics.shotsFromCover++;
        if(exposed)hideUntil=Math.max(hideUntil,state.tick+8);
        if(firstSeenAliveTick!==null) {
          metrics.spawnReactions.push({observedTick:firstSeenAliveTick,fireTick:state.tick,delayTicks:state.tick-firstSeenAliveTick});
          firstSeenAliveTick=null;
        }
      }
    }
    if(!camp||(state.tick-lastPlan>=30&&distance(t,camp)>0.6)) {
      camp=selectCamp(t,spawn,g);lastPlan=state.tick;
    }
    if(!routePlan||state.tick-routeTick>=6){routePlan=routes(t,g,enemy,others);routeTick=state.tick;}
    const atCamp=camp&&distance(t,camp)<0.55;
    const finishing=canShoot&&enemy.hp<=25&&aligned&&t.fireCooldownRemaining<=0;
    const danger=exposed&&!finishing&&(damaged||t.hp<=50||fired||t.fireCooldownRemaining>0.1||enemy.effects?.rapidFire>0||enemy.effects?.shield>0);
    if(danger||!enemy.alive&&!hiding)hiding=selectCover(t,enemy.alive?enemy:spawn,g,camp,routePlan,others);
    const health=(g.powerUps||[]).filter(p=>p.type==='health'&&distance(t,p)<9&&t.hp<=70)
      .map(p=>({p:{x:Math.floor(p.x)+0.5,y:Math.floor(p.y)+0.5},cost:routePlan.costs.get(Math.floor(p.y)*g.width+Math.floor(p.x))??Infinity}))
      .filter(p=>Number.isFinite(p.cost)).sort((a,b)=>a.cost-b.cost)[0];
    // Five-second respawn at 10 Hz; leave cover early enough to return and pre-aim.
    const returnLead=camp?Math.min(40,Math.ceil(distance(t,camp)/0.3)+12):20;
    const returnForSpawn=!enemy.alive&&deathTick!==null&&state.tick-deathTick>=50-returnLead;
    let mode,goal=null;
    if(danger&&hiding) {
      goal=hiding;mode='retreat behind cover';metrics.coverRetreatTicks++;
      hideUntil=Math.max(hideUntil,state.tick+8);
    } else if(health&&!returnForSpawn&&(!exposed||t.hp<=25)) {
      goal=health.p;mode='seek nearby health via cover';metrics.healthTripTicks++;
    } else if(!enemy.alive&&hiding&&!returnForSpawn) {
      goal=hiding;mode='hide during respawn delay';metrics.hiddenWaitTicks++;
    } else if(!exposed&&hiding&&state.tick<hideUntil&&enemy.alive&&!canShoot) {
      goal=hiding;mode='wait behind cover for the next shot';metrics.hiddenWaitTicks++;
    } else if(returnForSpawn) {goal=camp;mode=atCamp?'pre-aim and wait for respawn':'return to ambush before respawn';}
    else if(canShoot)mode=fired?'fire at live opponent':'track opponent and wait for alignment/cooldown';
    else if(atCamp)mode=enemy.alive?'guard opponent spawn':'pre-aim and wait for respawn';
    else {goal=camp||{x:Math.floor(spawn.x)+0.5,y:Math.floor(spawn.y)+0.5};mode=camp?'approach covered spawn firing position':'approach spawn and search for a firing lane';}
    if(mode!==lastMode) {
      history.push({tick:state.tick,mode,spawn:{...spawn},camp:camp?{...camp}:null,cover:hiding?{...hiding}:null});
      log('Spawn hunter ('+t.id+'): '+mode+'.');lastMode=mode;
    }
    if(!goal||distance(t,goal)<0.45)return;
    const path=[];let id=Math.floor(goal.y)*g.width+Math.floor(goal.x);
    while(id!==undefined){path.push({x:id%g.width+0.5,y:Math.floor(id/g.width)+0.5});id=routePlan.previous.get(id);}
    path.reverse();let next=path[Math.min(1,path.length-1)]||goal;
    if(path[0]&&distance(t,path[0])>0.3&&!clearWalk(t,next,g))next=path[0];
    if(path[2]&&clearWalk(t,path[2],g)&&!routePlan.exposed.has(Math.floor(path[2].y)*g.width+Math.floor(path[2].x)))next=path[2];
    if(!clearWalk(t,next,g))next=waypoint(t,next,g);
    const turn=diff(t.chassisRotation,angle(t,next));
    if(Math.abs(turn)>6)await api('/tank/rotate',{direction:turn>0?'right':'left'},key);
    if(Math.abs(turn)<20)await api('/tank/move',{direction:'forward'},key);
  };
  control.metrics=metrics;control.history=history;return control;
}

module.exports={createSpawnHunter,inferSpawn,selectCamp,selectCover,firingLane};
if(require.main===module) {
  require('./runner.cjs').runSingleBot(createSpawnHunter,'Spawn Hunter').catch(error=>{
    console.error(error.message);process.exitCode=1;
  });
}
