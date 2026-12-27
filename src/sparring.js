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

// Stagger the first engagement with a human. An AI already duelling them
// takes the first lane. Others can still play the objective or fight another
// opponent, then join the fight if it lasts. No extra HP or invulnerability.
export function waitForLane(w,p,q){
  if(q.bot||!(w.botLevel<2)||p.skill==='ace')return false
  const beginner=w.botLevel===0
  if(q.shieldEnd>0&&w.tick<q.shieldEnd+w.hz*(beginner?.75:.35))return true
  if((w.ground?p.focus:p.hunt)===q.id)return false
  const delay=w.hz*(beginner?2.4:1.1)
  for(const other of w.riders.values()){
    if(other===p||!other.bot||w.tick-other.engagedAt>=delay)continue
    if(w.ground?other.hp&&other.focus===q.id:w.alive(other)&&other.hunt===q.id)return true
  }
  return false
}
export function balanceSkills(w){
  if(w.mode==='range')return
  const seats=[...w.riders.values()],humans=seats.filter(p=>!p.bot||p.reserved)
  if(!humans.length)return
  // Lower median avoids one veteran turning a new player's duel into an
  // expert match. Verified server-side duel gains set a floor in Ranked.
  const band=p=>Math.max(p.botBand||0,w.ranked?skillBand(p.rating):0)
  const levels=humans.map(band).sort((a,b)=>a-b)
  const lobby=Object.hasOwn(targets,w.botRank)?targets[w.botRank]:levels[(levels.length-1)>>1]
  const level=w.mode==='easy'?0:lobby
  w.botLevel=level
  for(const team of [0,1,2]){
    const bots=seats.filter(p=>p.bot&&p.team===team)
    if(!bots.length)continue
    const mix=team?teamMix[level]:soloMix[level]
    let i=0
    for(const p of bots){
      const next=p.reserved||w.mode==='easy'?'novice':skill[mix[i++]]
      if(next===p.skill)continue
      p.skill=next
      // Bikes stream changes only. Ground clients receive a full roster.
      if(!w.ground)w.updateSeat(p)
    }
  }
}
