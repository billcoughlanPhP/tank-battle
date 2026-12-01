let base = 'http://localhost:3001';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(path, body, key) {
  const r = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type':'application/json', ...(key ? {'X-API-Key':key} : {})}, ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal:AbortSignal.timeout(5000)});
  const data = await r.json();
  if (!r.ok) throw new Error(path + ': ' + JSON.stringify(data));
  return data;
}
const angle = (a,b) => (Math.atan2(b.x-a.x, -(b.y-a.y))*180/Math.PI+360)%360;
const diff = (a,b) => ((b-a+540)%360)-180;
function clear(a,b,g) {
  const n = Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)*12);
  for(let i=1;i<=n;i++) {
    const x=Math.floor(a.x+(b.x-a.x)*i/n), y=Math.floor(a.y+(b.y-a.y)*i/n);
    if(x<0||y<0||x>=g.width||y>=g.height||g.cells[y][x]===1) return false;
  }
  return true;
}
function clearWalk(a,b,g) {
  const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)*12));
  for(let i=0;i<=n;i++) {
    const x=a.x+(b.x-a.x)*i/n,y=a.y+(b.y-a.y)*i/n;
    if(x<0.42||y<0.42||x+0.42>=g.width||y+0.42>=g.height) return false;
    for(let cy=Math.floor(y-0.42);cy<=Math.floor(y+0.42);cy++)
      for(let cx=Math.floor(x-0.42);cx<=Math.floor(x+0.42);cx++) if(g.cells[cy][cx]===1)return false;
  }
  return true;
}
function waypoint(a,b,g) {
  if(clearWalk(a,b,g)) return b;
  const sx=Math.floor(a.x), sy=Math.floor(a.y), gx=Math.floor(b.x), gy=Math.floor(b.y);
  const queue=[[sx,sy]], prev=new Map([[`${sx},${sy}`,null]]);
  let end=null;
  for(let i=0;i<queue.length;i++) {
    const [x,y]=queue[i];
    if(x===gx&&y===gy) {end=[x,y];break;}
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx=x+dx,ny=y+dy,k=`${nx},${ny}`;
      if(nx<0||ny<0||nx>=g.width||ny>=g.height||g.cells[ny][nx]===1||prev.has(k)) continue;
      prev.set(k,[x,y]);queue.push([nx,ny]);
    }
  }
  if(!end) return {x:15,y:15};
  const path=[];
  while(end) {path.push({x:end[0]+0.5,y:end[1]+0.5});end=prev.get(end.join(','));}
  path.reverse();
  let target=path[Math.min(1,path.length-1)];
  for(const p of path.slice(1)) {if(clearWalk(a,p,g)) target=p;else break;}
  return target;
}

function setServer(url = 'http://localhost:3001') {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Use an HTTP or HTTPS server URL');
  base = parsed.href.replace(/\/$/, '');
}
module.exports = {api, sleep, angle, diff, clear, clearWalk, waypoint, setServer};
