// Send a four-level preference, never a profile or a rating. This is only
// a hint for computer opponents. It has no effect on human stats or pairing.
export const skillBand=n=>Number.isFinite(n)?n>=1250?3:n>=1150?2:n>=1050?1:0:0
export const bandHint=n=>/^[0-3]$/.test(String(n))?Number(n):0
const targets={Bronze:0,Silver:0,Gold:1,Platinum:2,Apex:3}
const skill=['novice','regular','ace']
// The first one, two or three seats are used for a team, up to five
// for free-for-all. Give a smaller bot contingent a similar spread.
const teamMix=[[0,1,0],[1,0,2],[1,2,1],[2,2,1]]
const soloMix=[[0,0,1,0,0],[1,0,2,1,0],[1,2,1,2,1],[2,2,1,2,2]]
export function balanceSkills(w){
  if(w.mode==='range')return
  const seats=[...w.riders.values()],humans=seats.filter(p=>!p.bot)
  if(!humans.length)return
  // Lower median avoids one veteran turning a new player's duel into an
  // expert match. Verified server-side duel gains set a floor in Ranked.
  const band=p=>Math.max(p.botBand||0,w.ranked?skillBand(p.rating):0)
  const levels=humans.map(band).sort((a,b)=>a-b)
  const lobby=Object.hasOwn(targets,w.botRank)?targets[w.botRank]:levels[(levels.length-1)>>1]
  const level=w.mode==='easy'?0:lobby
  for(const team of [0,1,2]){
    const bots=seats.filter(p=>p.bot&&p.team===team)
    if(!bots.length)continue
    const mix=team?teamMix[level]:soloMix[level]
    for(let i=0;i<bots.length;i++){
      const p=bots[i]
      const next=w.mode==='easy'?'novice':skill[mix[i]]
      if(next===p.skill)continue
      p.skill=next
      // Bikes stream changes only. Ground clients receive a full roster.
      if(!w.ground)w.updateSeat(p)
    }
  }
}
