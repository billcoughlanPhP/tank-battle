const {api,angle,diff,clear,clearWalk,waypoint}=require('./common.cjs');
const {opponents,chooseOpponent,threatens,ownDeaths}=require('./opponents.cjs');
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const elev=(p,g)=>g.elevation[Math.floor(p.y)]?.[Math.floor(p.x)]??0;
function lane(a,b,g) {
  if(!clear(a,b,g))return false;
  const n=Math.ceil(dist(a,b)*12),h=elev(a,g);
  for(let i=1;i<=n;i++)if(elev({x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n},g)>h)return false;
  return true;
}
function createTacticalTank({log=console.log}={}) {
  let targetId=null;
  let cells=null,plans=null,planTick=-999,lastDeaths=0,lastMode='',hideUntil=0;
  const history=[],metrics={ticks:0,coveredTicks:0,exposedTicks:0,retreatTicks:0,shotsFromCover:0};
  const control=async(t,s,key,_drive,fire)=>{
    const g=s.grid,enemy=chooseOpponent(t,s,lane,targetId),others=opponents(t,s);
    if(!enemy)return;
    if(targetId!==enemy.id){plans=null;targetId=enemy.id;}
    if(!cells) {
      cells=[];let obstacles=0,hills=0,valleys=0;
      for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++) {
        if(g.cells[y][x]===1){obstacles++;continue;}
        const p={x:x+0.5,y:y+0.5,id:y*g.width+x};
        const adjacent=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>({x:x+dx,y:y+dy}));
        p.cover=adjacent.filter(a=>g.cells[a.y]?.[a.x]===1||(g.elevation[a.y]?.[a.x]??0)>elev(p,g)).length;
        p.exits=adjacent.filter(a=>a.x>=0&&a.y>=0&&a.x<g.width&&a.y<g.height&&g.cells[a.y][a.x]===0).length;
        if(elev(p,g)===2)hills++;if(elev(p,g)===0)valleys++;
        cells.push(p);
      }
      control.mapSummary={width:g.width,height:g.height,obstacles,hills,valleys,coverCells:cells.filter(p=>p.cover>0).length,knowledge:'Full spectator map, current pickups and all tank positions'};
      log('MAP '+JSON.stringify(control.mapSummary));
    }
    const deaths=ownDeaths(t,s);
    if(deaths!==lastDeaths){plans=null;hideUntil=0;lastDeaths=deaths;}
    const threat=others.some(other=>threatens(other,t,g,lane));
    const shot=enemy.alive&&dist(t,enemy)<13.5&&lane(t,enemy,g);
    metrics.ticks++;if(threat)metrics.exposedTicks++;else metrics.coveredTicks++;
    const aim=angle(t,enemy);
    await api('/tank/turret',{angle:aim},key);
    const aligned=Math.abs(diff((t.chassisRotation+t.turretRotation)%360,aim))<Math.min(2,Math.atan2(0.32,Math.max(1,dist(t,enemy)))*180/Math.PI);
    if(shot&&aligned&&t.fireCooldownRemaining<=0) {
      await fire(t,key);if(!threat)metrics.shotsFromCover++;
      if(threat)hideUntil=Math.max(hideUntil,s.tick+12);
    }
    if(!plans||s.tick-planTick>=8) {
      const byId=new Map(cells.map(p=>[p.id,p]));
      const start=Math.floor(t.y)*g.width+Math.floor(t.x);
      const cost=new Map([[start,0]]),prev=new Map(),visited=new Set();
      const exposed=new Map(cells.map(p=>[p.id,others.some(other=>threatens(other,p,g,lane))]));
      // Dijkstra costs prefer routes behind buildings and raised terrain.
      for(let count=0;count<cells.length;count++) {
        let id=null,best=Infinity;
        for(const [candidate,value]of cost)if(!visited.has(candidate)&&value<best){id=candidate;best=value;}
        if(id===null)break;visited.add(id);
        const p=byId.get(id);if(!p)continue;
        for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx=Math.floor(p.x)+dx,ny=Math.floor(p.y)+dy;
          if(nx<0||ny<0||nx>=g.width||ny>=g.height)continue;
          const next=ny*g.width+nx,n=byId.get(next);if(!n)continue;
          const risk=exposed.get(next)?(t.hp<=50?9:4):0;
          const value=best+1+risk+(n.exits<2?1.5:0);
          if(value<(cost.get(next)??Infinity)){cost.set(next,value);prev.set(next,id);}
        }
      }
      plans={byId,start,cost,prev,exposed};planTick=s.tick;
    }
    const {byId,cost,prev,exposed}=plans;
    const pickups=s.grid.powerUps.map(p=>{
      const id=Math.floor(p.y)*g.width+Math.floor(p.x),routeCost=cost.get(id)??Infinity;
      let value=0;
      if(p.type==='health'&&t.hp<=75)value=(100-t.hp)*6;
      if(p.type==='shield'&&t.effects.shield<=0)value=150;
      if(p.type==='rapidfire'&&t.effects.rapidFire<=0)value=120;
      if(p.type==='speed'&&t.effects.speedBoost<=0)value=80;
      if(p.type==='emp'&&enemy.alive)value=90;
      return {p:byId.get(id),type:p.type,utility:value/(routeCost+5)};
    }).filter(p=>p.p&&p.utility>0).sort((a,b)=>b.utility-a.utility);
    const health=pickups.find(p=>p.type==='health');
    const hide=cells.filter(p=>!exposed.get(p.id)&&p.exits>=2&&dist(t,p)>0.7)
      .sort((a,b)=>(cost.get(a.id)??Infinity)-Math.min(a.cover,2)*1.2- Math.min(dist(a,enemy),12)*0.08-((cost.get(b.id)??Infinity)-Math.min(b.cover,2)*1.2-Math.min(dist(b,enemy),12)*0.08))[0];
    const firingPositions=cells.filter(p=>p.exits>=2&&enemy.alive&&dist(p,enemy)>5&&dist(p,enemy)<13&&lane(p,enemy,g))
      .sort((a,b)=>((cost.get(a.id)??Infinity)+(exposed.get(a.id)?10:0)-a.cover*2)-((cost.get(b.id)??Infinity)+(exposed.get(b.id)?10:0)-b.cover*2));
    let target=null,mode;
    const danger=threat&&(t.hp<=50||enemy.effects.rapidFire>0||enemy.effects.shield>0||t.hp<enemy.hp||hideUntil>s.tick||!shot);
    if(danger&&hide&&!(shot&&enemy.hp<=25&&aligned&&t.fireCooldownRemaining<=0)) {
      target=hide;mode='break firing line and hide';metrics.retreatTicks++;
    } else if(t.hp<=50&&health) {target=health.p;mode='recover via a covered route';}
    else if(!threat&&hideUntil>s.tick&&!shot) {mode='wait behind cover';}
    else if(shot&&(!threat||enemy.hp<=25||t.effects.shield>0)) {mode=threat?'take a shot then retreat':'fire from protected high ground';}
    else if(pickups[0]&&(!shot||t.hp<=75)) {target=pickups[0].p;mode='covered route to '+pickups[0].type;}
    else if(enemy.alive&&firingPositions[0]) {target=firingPositions[0];mode='flank toward a protected firing position';}
    else if(hide) {target=hide;mode='reposition behind cover';}
    else {mode='hold cover';}
    if(mode!==lastMode) {
      history.push({tick:s.tick,mode,hp:t.hp,enemyHp:enemy.hp,target:target?{x:target.x,y:target.y}:null});
      log('Cover ('+t.id+'): '+mode+' (HP '+t.hp+').');lastMode=mode;
    }
    if(!target||dist(t,target)<0.35)return;
    const goalId=target.id;
    let path=[],id=goalId;
    while(id!==undefined){path.push(byId.get(id));id=prev.get(id);}
    path=path.reverse().filter(Boolean);
    let next=path[Math.min(1,path.length-1)]||target;
    if(path[0]&&dist(t,path[0])>0.3&&!clearWalk(t,next,g))next=path[0];
    // Limit shortcuts to preserve the route's cover preference.
    if(path[2]&&clearWalk(t,path[2],g)&&!exposed.get(path[2].id))next=path[2];
    if(!clearWalk(t,next,g))next=waypoint(t,next,g);
    const turn=diff(t.chassisRotation,angle(t,next));
    if(Math.abs(turn)>6)await api('/tank/rotate',{direction:turn>0?'right':'left'},key);
    if(Math.abs(turn)<18)await api('/tank/move',{direction:'forward'},key);
  };
  control.history=history;control.metrics=metrics;return control;
}
module.exports={createTacticalTank};

if (require.main === module) {
  require('./runner.cjs').runSingleBot(createTacticalTank, 'Cover').catch(error => {
    console.error(error.message); process.exitCode = 1;
  });
}
