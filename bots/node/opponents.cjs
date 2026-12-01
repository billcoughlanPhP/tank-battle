const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function opponents(t,state){return state.tanks.filter(other=>other.id!==t.id);}
function chooseOpponent(t,state,lane,previousId=null) {
  const others=opponents(t,state);
  if(others.length===1)return others[0];
  const living=others.filter(other=>other.alive),candidates=living.length?living:others;
  return candidates.map(other=>{
    const range=distance(t,other);
    const shot=other.alive&&range<14&&lane(t,other,state.grid);
    const threat=other.alive&&range<15&&lane(other,t,state.grid);
    return {other,cost:range+(other.hp||0)*0.015-(shot?8:0)-(threat?4:0)-(other.id===previousId?3:0)};
  }).sort((a,b)=>a.cost-b.cost)[0]?.other;
}
function threatens(enemy,position,grid,lane){return enemy.alive&&distance(enemy,position)<15&&lane(enemy,position,grid);}
function ownDeaths(t,state) {
  // Tournaments supply live counts; scores preserve two-player compatibility.
  return state.matchStats?.[t.id]?.deaths??Object.entries(state.score||{}).filter(([id])=>id!==t.id).reduce((total,[,score])=>total+score,0);
}
module.exports={opponents,chooseOpponent,threatens,ownDeaths};
