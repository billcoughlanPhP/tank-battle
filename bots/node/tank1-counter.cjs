const {api,angle,diff,clear,clearWalk,waypoint}=require('./common.cjs');
const {opponents,chooseOpponent,threatens,ownDeaths}=require('./opponents.cjs');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const height=(p,g)=>g.elevation[Math.floor(p.y)]?.[Math.floor(p.x)]??0;
function lane(a,b,g) {
  if(!clear(a,b,g))return false;
  const steps=Math.ceil(distance(a,b)*12),h=height(a,g);
  for(let i=1;i<=steps;i++)if(height({x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps},g)>h)return false;
  return true;
}
function createCounterTank({log=console.log}={}) {
  let targetId=null;
  let cells=null,route=null,lastPlan=-999,lastMode='',lastDeath=0;
  const history=[],metrics={terrainRepositions:0,healthDenialDecisions:0,boostAttacks:0,shots:0};
  const control=async(t,s,key,_drive,fire)=>{
    const g=s.grid,enemy=chooseOpponent(t,s,lane,targetId),others=opponents(t,s);
    if(!enemy)return;
    if(targetId!==enemy.id){route=null;targetId=enemy.id;}
    if(!cells){cells=[];for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++)if(g.cells[y][x]===0)cells.push({x:x+0.5,y:y+0.5,id:y*g.width+x});}
    const deaths=ownDeaths(t,s);
    if(deaths!==lastDeath){route=null;lastDeath=deaths;}
    const range=distance(t,enemy),canFire=enemy.alive&&range<14&&lane(t,enemy,g);
    const threatened=others.some(other=>threatens(other,t,g,lane));
    const boosted=t.effects.shield>0||t.effects.rapidFire>0;
    const aim=angle(t,enemy);
    await api('/tank/turret',{angle:aim},key);
    if(canFire&&t.fireCooldownRemaining<=0&&Math.abs(diff((t.chassisRotation+t.turretRotation)%360,aim))<Math.min(2,Math.atan2(0.32,Math.max(range,1))*180/Math.PI)) {
      await fire(t,key);metrics.shots++;
    }
    if(!route||s.tick-lastPlan>=5) {
      const byId=new Map(cells.map(p=>[p.id,p])),start=Math.floor(t.y)*g.width+Math.floor(t.x);
      const costs=new Map([[start,0]]),previous=new Map(),visited=new Set();
      const risk=new Map(cells.map(p=>[p.id,others.some(other=>threatens(other,p,g,lane))]));
      for(let i=0;i<cells.length;i++) {
        let id=null,best=Infinity;
        for(const [candidate,cost]of costs)if(cost<best&&!visited.has(candidate)){id=candidate;best=cost;}
        if(id===null)break;visited.add(id);const p=byId.get(id);if(!p)continue;
        for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const x=Math.floor(p.x)+dx,y=Math.floor(p.y)+dy;
          if(x<0||y<0||x>=g.width||y>=g.height)continue;
          const next=y*g.width+x;if(!byId.has(next))continue;
          const cost=best+1+(risk.get(next)?(t.hp<=50&&!boosted?5:0.8):0);
          if(cost<(costs.get(next)??Infinity)){costs.set(next,cost);previous.set(next,id);}
        }
      }
      route={byId,costs,previous,risk};lastPlan=s.tick;
    }
    const {byId,costs,previous,risk}=route;
    const pickups=s.grid.powerUps.map(p=>{
      const id=Math.floor(p.y)*g.width+Math.floor(p.x),cost=costs.get(id)??Infinity;
      let value=0;
      if(p.type==='health'&&t.hp<=70)value=(100-t.hp)*5;
      if(p.type==='health'&&enemy.alive&&enemy.hp<=50&&distance(t,p)<distance(enemy,p)+3)value=Math.max(value,140);
      if(p.type==='shield'&&t.effects.shield<=0)value=150;
      if(p.type==='rapidfire'&&t.effects.rapidFire<=0)value=170;
      if(p.type==='speed'&&t.effects.speedBoost<=0)value=80;
      if(p.type==='emp'&&enemy.alive&&range<16&&distance(t,p)<5)value=180;
      return {p:byId.get(id),type:p.type,cost,utility:value/(cost+4)};
    }).filter(p=>p.p&&p.utility>0).sort((a,b)=>b.utility-a.utility);
    const health=pickups.find(p=>p.type==='health'&&t.hp<=70);
    const denial=pickups.find(p=>p.type==='health'&&enemy.alive&&enemy.hp<=50&&distance(enemy,p.p)<12&&distance(t,p.p)<distance(enemy,p.p)+3);
    // Prefer a firing lane on equal/higher terrain over chasing a hidden tank uphill.
    const attack=cells.filter(p=>enemy.alive&&distance(p,enemy)>4&&distance(p,enemy)<13&&lane(p,enemy,g)).map(p=>({p,cost:(costs.get(p.id)??Infinity)*0.8-height(p,g)*4+(risk.get(p.id)?(t.hp<enemy.hp&&!boosted?10:3):0)+Math.abs(distance(p,enemy)-8)*0.4})).sort((a,b)=>a.cost-b.cost)[0];
    let target=null,mode;
    if(canFire&&(!threatened||boosted||enemy.hp<=25||t.hp>=enemy.hp)) {
      mode=boosted?'press the boost advantage':'hold a valid firing lane';
      if(boosted)metrics.boostAttacks++;
    } else if(t.hp<=50&&health) {target=health.p;mode='recover before re-engaging';}
    else if(threatened&&!canFire&&attack) {target=attack.p;mode='flank onto firing terrain';metrics.terrainRepositions++;}
    else if(denial&&!boosted) {target=denial.p;mode='cut off the health retreat';metrics.healthDenialDecisions++;}
    else if(boosted&&enemy.alive&&attack) {target=attack.p;mode='press the boost advantage';metrics.boostAttacks++;}
    else if(pickups[0]&&(pickups[0].cost<12||!attack||!enemy.alive)) {target=pickups[0].p;mode='prepare with '+pickups[0].type;}
    else if(attack) {target=attack.p;mode='flank onto firing terrain';metrics.terrainRepositions++;}
    else if(pickups[0]) {target=pickups[0].p;mode='prepare with '+pickups[0].type;}
    else {target=cells.filter(p=>height(p,g)===2).sort((a,b)=>distance(t,a)-distance(t,b))[0];mode='control high ground';}
    if(mode!==lastMode){history.push({tick:s.tick,mode,hp:t.hp,enemyHp:enemy.hp,target:target?{x:target.x,y:target.y}:null});log('Counter ('+t.id+'): '+mode+' (HP '+t.hp+').');lastMode=mode;}
    if(!target||distance(t,target)<0.35)return;
    const path=[];let id=target.id;
    while(id!==undefined){path.push(byId.get(id));id=previous.get(id);}
    path.reverse();let next=path[Math.min(1,path.length-1)]||target;
    if(path[0]&&distance(t,path[0])>0.3&&!clearWalk(t,next,g))next=path[0];
    for(const p of path.slice(2,6)){if(p&&clearWalk(t,p,g))next=p;else break;}
    if(!clearWalk(t,next,g))next=waypoint(t,next,g);
    const turn=diff(t.chassisRotation,angle(t,next));
    if(Math.abs(turn)>6)await api('/tank/rotate',{direction:turn>0?'right':'left'},key);
    if(Math.abs(turn)<20)await api('/tank/move',{direction:'forward'},key);
  };
  control.history=history;control.metrics=metrics;return control;
}
module.exports={createCounterTank};

if (require.main === module) {
  require('./runner.cjs').runSingleBot(createCounterTank, 'Counter').catch(error => {
    console.error(error.message); process.exitCode = 1;
  });
}
