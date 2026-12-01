const {playMatch}=require('./play-match.cjs');
const {createSpawnHunter}=require('./spawn-hunter.cjs');

async function playSpawnMatch(server='http://localhost:3001') {
  const result=await playMatch(server,{
    tank2Factory:createSpawnHunter,
    tank2Name:'Spawn Hunter',
    description:'New match: Tank 1 counter strategy versus Tank 2 spawn hunter.',
  });
  result.strategies={tank1:'counter',tank2:'spawn-hunter'};
  if(process.env.MATCH_RESULT_PATH)require('node:fs').writeFileSync(process.env.MATCH_RESULT_PATH,JSON.stringify(result,null,2));
  return result;
}
module.exports={playSpawnMatch};
if(require.main===module) {
  if(process.argv[2]==='--help')console.log('Usage: node play-spawn-match.cjs [SERVER_URL]\nCreates a fresh match: Tank 1 counter versus Tank 2 spawn hunter.');
  else playSpawnMatch(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
}
