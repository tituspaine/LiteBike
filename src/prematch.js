// Coordinates are [center X, center Z, width, depth] in metres. Odd dimensions
// put each face halfway between two board cells. Leave a full lane behind
// every spawn, across midfield, and through both moving Frontline posts.
const mirror=(x,z,w,d)=>[[x,z,w,d],[-x,z,w,d],[x,-z,w,d],[-x,-z,w,d]]
const plans=[
  {id:0,name:'Nova City',obstacles:[
    ...mirror(59,43,17,17), ...mirror(109,128,19,19)
  ]},
  {id:1,name:'Polar Rift',obstacles:[
    ...mirror(87,42,73,9), ...mirror(42,125,9,45)
  ]},
  {id:2,name:'Ember Core',obstacles:[
    ...mirror(45,42,11,21), ...mirror(103,49,37,9),
    ...mirror(79,118,53,9), [0,133,15,29],[0,-133,15,29]
  ]}
]
// Scale the whole plan together for smaller groups. Collision cells, the
// studio map previews, the minimap and the 3D street meshes use this layout.
const layouts=new Map()
export function obstaclesFor(id,size=110){
  if(!Number.isInteger(id)||!plans[id])return []
  const key=size*4+id
  if(!layouts.has(key)){
    const s=size/164
    const odd=n=>2*Math.round((n*s-1)/2)+1
    const pos=v=>Math.sign(v)*Math.round(Math.abs(v)*s)
    layouts.set(key,plans[id].obstacles.map(([x,z,w,d])=>[pos(x),pos(z),odd(w),odd(d)]))
  }
  return layouts.get(key)
}
export const MAPS=plans.map(m=>({...m,obstacles:obstaclesFor(m.id)}))
export const VOTE_SECONDS=6, INTRO_SECONDS=4.5, COUNTDOWN_SECONDS=3

function setMap(w,id){
  if(w.map===id)return
  w.map=id
  w.mapDirty=true
  w.blocked.fill(0)
  w.obstacles=obstaclesFor(id,w.size)
  for(const [x,z,width,depth] of w.obstacles){
    const first=w.index(x-(width-1)/2,z-(depth-1)/2)
    for(let i=0;i<depth;i++){
      const start=first+i*w.width
      w.blocked.fill(1,start,start+width)
    }
  }
}

export function beginMatch(w){
  if(!w.withPregame){
    if(w.fixedMap!==null)setMap(w,w.fixedMap)
    return
  }
  const repeat=w.result?.phase==='podium'
  const vote=w.fixedMap===null
  const first=vote?Math.floor(Math.random()*MAPS.length):w.fixedMap
  const second=(first+1+Math.floor(Math.random()*(MAPS.length-1)))%MAPS.length
  const pause=vote?VOTE_SECONDS:0
  w.startAt=w.tick+(pause+(repeat?0:INTRO_SECONDS*2)+COUNTDOWN_SECONDS)*w.hz
  w.roundEnd+=w.startAt-w.tick
  w.pregame={
    phase:vote?'vote':repeat?'countdown':'opponents',choices:vote?[first,second]:[first],repeat,
    until:repeat&&!vote?w.startAt:w.tick+Math.round((pause || INTRO_SECONDS)*w.hz),votes:{}
  }
  // Capture the completed match before scores reset. The stats belong to
  // current rider IDs, never to the seats replacing them on disconnect.
  w.previous=Object.fromEntries(Array.from(w.riders.values(),p=>[p.id,[p.matchKos,p.roundWins]]))
  w.previousDirty=true
  w.pregameDirty=true
  w.botBallots=new Map()
  setMap(w,w.fixedMap??0)
}

export function castVote(w,p,id){
  const g=w.pregame
  if(g?.phase!=='vote'||!g.choices.includes(id)||!p||w.riders.get(p.id)!==p)return false
  if(g.votes[p.id]!==id){
    g.votes[p.id]=id
    w.pregameDirty=true
  }
  return true
}

export function removeVoter(w,p){
  if(w.previous)delete w.previous[p.id]
  if(w.pregame?.phase!=='vote')return
  w.botBallots.delete(p.id)
  delete w.pregame.votes[p.id]
  w.pregameDirty=true
}

function tally(g){
  const counts=MAPS.map(()=>0)
  for(const id of Object.values(g.votes))counts[id]++
  return counts
}

export function stepPregame(w){
  const g=w.pregame
  ++w.tick
  if(g.phase==='vote'){
    // A bot gets one ballot just like a human. Stagger votes and allow
    // backfilled bots to vote even when they join in the final second.
    for(const p of w.riders.values())if(p.bot&&g.votes[p.id]===undefined){
      if(!w.botBallots.has(p.id)){
        const left=g.until-w.tick
        w.botBallots.set(p.id,w.tick+Math.floor((.14+Math.random()*.68)*left))
      }
      if(w.tick>=w.botBallots.get(p.id))castVote(w,p,g.choices[Math.floor(Math.random()*2)])
    }
  }
  if(w.tick<g.until)return
  w.pregameDirty=true
  if(g.phase==='vote'){
    const [a,b]=g.choices,counts=tally(g)
    const winner=counts[a]===counts[b] ? (Math.random()<.5?a:b) : counts[a]>counts[b]?a:b
    setMap(w,winner)
    g.phase=g.repeat?'countdown':'opponents'
    g.until=g.repeat?w.startAt:w.tick+Math.round(INTRO_SECONDS*w.hz)
    // Re-evaluate all runways against the chosen obstacles before introductions.
    for(const p of w.riders.values())w.spawn(p)
  }else if(g.phase==='opponents'){
    g.phase='team'
    g.until=w.startAt-COUNTDOWN_SECONDS*w.hz
  }else if(g.phase==='team'){
    g.phase='countdown'
    g.until=w.startAt
  }else{
    w.pregame=null
    w.botBallots=null
    w.previous=null
    // Refresh anchors together, including riders who joined during intros.
    for(const p of w.riders.values())w.dirty.add(p)
    if(w.ranked){w.duelEnd=w.tick+30*w.hz;w.match(true)}
  }
}

export function matchPacket(w,packet,initial){
  if(initial)packet.capacity=w.capacity
  if(initial||w.mapDirty)packet.map=w.map
  if(w.pregame&&(initial||w.previousDirty))packet.previous={...w.previous}
  if(initial||w.pregameDirty){
    const g=w.pregame
    packet.pregame=g?{...g,votes:{...g.votes},counts:tally(g)}:null
  }
  // Full snapshots for late joiners must not consume a pending room delta.
  if(!initial)w.pregameDirty=w.mapDirty=w.previousDirty=false
}
