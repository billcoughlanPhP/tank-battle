const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {setServer}=require('./common.cjs');
const {createSpawnHunter,inferSpawn,selectCamp,selectCover,firingLane}=require('./spawn-hunter.cjs');

const grid=(size=20)=>({width:size,height:size,cells:Array.from({length:size},()=>Array(size).fill(0)),elevation:Array.from({length:size},()=>Array(size).fill(1)),powerUps:[]});
const tank=(id,x,y)=>({id,x,y,alive:true,hp:100,chassisRotation:90,turretRotation:0,fireCooldownRemaining:0,effects:{}});
const scenario=()=>({tick:10,grid:grid(),score:{tank1:0,tank2:0},tanks:[tank('tank1',7,17),tank('tank2',17,17)],events:[]});
const server=http.createServer((req,res)=>{req.resume();res.setHeader('Content-Type','application/json');res.end('{"success":true}');});
before(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));setServer('http://127.0.0.1:'+server.address().port);});
after(async()=>{await new Promise(resolve=>server.close(resolve));});

test('spawn inference scales with map dimensions and works for either opponent',()=>{
  for(const size of [20,30,50]) {
    const state={grid:grid(size),tanks:[{id:'tank1'},{id:'tank2'}]};
    assert.deepEqual(inferSpawn('tank1',state),{x:3,y:3,heading:135,source:'map spawn rules'});
    assert.deepEqual(inferSpawn('tank2',state),{x:size-3,y:size-3,heading:315,source:'map spawn rules'});
  }
});
test('camp is reachable, within firing range, and has a clear spawn firing lane',()=>{
  const g=grid();g.cells[17][12]=1;
  const spawn={x:17,y:17,heading:315},camp=selectCamp(tank('tank1',3,3),spawn,g);
  assert.ok(camp);assert.ok(Math.hypot(camp.x-spawn.x,camp.y-spawn.y)>=5);
  assert.ok(Math.hypot(camp.x-spawn.x,camp.y-spawn.y)<=12);
  assert.ok(firingLane(camp,spawn,g));assert.equal(g.cells[Math.floor(camp.y)][Math.floor(camp.x)],0);
});
test('pre-aims without firing at a dead tank, then fires on first observed aligned respawn',async()=>{
  const state=scenario(),control=createSpawnHunter();let shots=0;
  const fire=async()=>{shots++;return {success:true};};
  state.tanks[1].alive=false;state.tanks[1].hp=0;
  await control(state.tanks[0],state,'test-key',null,fire);assert.equal(shots,0);
  state.tick=11;state.tanks[1].alive=true;state.tanks[1].hp=100;
  state.events=[{type:'spawn',tick:11,data:{tank:'tank2'}}];
  await control(state.tanks[0],state,'test-key',null,fire);
  assert.equal(shots,1);assert.equal(control.metrics.spawnReactions[0].delayTicks,0);
});
test('does not fire while cooling down or before turret alignment',async()=>{
  const state=scenario();let shots=0;const fire=async()=>{shots++;return {success:true};};
  state.tanks[0].fireCooldownRemaining=0.3;
  await createSpawnHunter()(state.tanks[0],state,'test-key',null,fire);
  state.tanks[0].fireCooldownRemaining=0;state.tanks[0].chassisRotation=0;
  await createSpawnHunter()(state.tanks[0],state,'test-key',null,fire);assert.equal(shots,0);
});
test('does not fire through a building or higher terrain',async()=>{
  for(const obstacle of ['building','hill']){
    const state=scenario();let shots=0;
    if(obstacle==='building')state.grid.cells[17][12]=1;else state.grid.elevation[17][12]=2;
    await createSpawnHunter()(state.tanks[0],state,'test-key',null,async()=>{shots++;return {success:true};});
    assert.equal(shots,0,obstacle);
  }
});

function addCover(g){for(let y=14;y<=16;y++)g.cells[y][9]=1;return g;}

test('finds reachable cover that blocks enemy return fire near the ambush',()=>{
  const state=scenario();addCover(state.grid);
  const camp=selectCamp(state.tanks[0],{x:17,y:17,heading:315},state.grid);
  const cover=selectCover(state.tanks[0],state.tanks[1],state.grid,camp);
  assert.ok(cover);assert.ok(distanceForTest(cover,camp)<=5);
  assert.equal(firingLane(state.tanks[1],cover,state.grid),false);
});
const distanceForTest=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('retreats behind cover when exposed, damaged and cooling down',async()=>{
  const state=scenario();addCover(state.grid);
  state.tanks[0].hp=25;state.tanks[0].fireCooldownRemaining=0.5;
  const control=createSpawnHunter();let shots=0;
  await control(state.tanks[0],state,'test-key',null,async()=>{shots++;return {success:true};});
  assert.equal(control.history.at(-1).mode,'retreat behind cover');
  assert.ok(control.history.at(-1).cover);assert.equal(shots,0);
  assert.equal(control.metrics.coverRetreatTicks,1);
});

test('hides during respawn delay but returns to pre-aim before respawn',async()=>{
  const state=scenario();addCover(state.grid);
  state.tanks[1].alive=false;state.tanks[1].hp=0;
  const control=createSpawnHunter();let shots=0;
  const fire=async()=>{shots++;return {success:true};};
  await control(state.tanks[0],state,'test-key',null,fire);
  assert.equal(control.history.at(-1).mode,'hide during respawn delay');
  const hiding=control.history.at(-1).cover;
  state.tanks[0].x=hiding.x;state.tanks[0].y=hiding.y;
  state.tick+=49;
  await control(state.tanks[0],state,'test-key',null,fire);
  assert.match(control.history.at(-1).mode,/return to ambush before respawn|pre-aim and wait for respawn/);
  assert.equal(shots,0);
});

test('seeks nearby health while damaged and the opponent is dead',async()=>{
  const state=scenario();state.tanks[0].hp=50;state.tanks[1].alive=false;
  state.grid.powerUps=[{id:'health-test',type:'health',x:5,y:17,amount:30}];
  const control=createSpawnHunter();
  await control(state.tanks[0],state,'test-key',null,async()=>({success:true}));
  assert.equal(control.history.at(-1).mode,'seek nearby health via cover');
  assert.equal(control.metrics.healthTripTicks,1);
});
