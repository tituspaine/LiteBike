import test from 'node:test'
import assert from 'node:assert/strict'
import {World, DX, DZ, HEAT, PODIUM, MODES, TEAM_MODES} from '../src/sim.js'
import {MAPS, VOTE_SECONDS, INTRO_SECONDS,COUNTDOWN_SECONDS} from '../src/prematch.js'
import {View} from '../src/net.js'

function advance(w,count){for(let i=0;i<count;i++)w.step()}

test('ballots belong to active seats, bot votes arrive and map changes are sent once',()=>{
  const w=new World('multiplayer',{pregame:true})
  const p=w.addHuman(null,3)
  const [a,b]=w.pregame.choices
  assert.ok(a!==b && MAPS[a] && MAPS[b])
  assert.equal(w.vote(p,'0'),false)
  assert.equal(w.vote(p,3-a-b),false)
  assert.equal(w.vote(p,a),true)
  assert.equal(w.vote(p,b),true)
  const snap=w.packet(p.id)
  assert.deepEqual(snap.pregame.votes,{[p.id]:b})
  assert.equal(snap.pregame.counts[b],1)
  assert.equal(w.packet().pregame.votes[p.id],b)
  assert.equal(w.packet().pregame,undefined)
  advance(w,(VOTE_SECONDS-1)*w.hz)
  const bots=w.packet().pregame
  assert.equal(Object.keys(bots.votes).length,6)
  const old=[...w.riders.values()].find(q=>q.bot)
  const newcomer=w.addHuman(null,old.color)
  assert.equal(w.vote(old,a),false)
  assert.equal(w.packet().pregame.votes[old.id],undefined)
  assert.equal(w.vote(newcomer,b),true)
  while(w.humans<w.capacity)assert.ok(w.vote(w.addHuman(),b))
  advance(w,w.hz)
  assert.equal(w.vote(p,a),false)
  assert.equal(w.map,b)
  assert.equal(w.packet(p.id).map,b)
  assert.equal(w.packet().pregame.phase,'opponents')
  const delta=w.packet()
  assert.ok(!('map' in delta)&&!('pregame' in delta))
})

test('the full match clock and spawn protection survive the vote and both introductions',()=>{
  for(const mode of Object.keys(MODES)){
    const w=new World(mode,{pregame:true}),view=new View(mode)
    const p=w.addHuman('A',0)
    const sample=()=>view.frame(1000*w.tick/w.hz,'live',0)
    const receive=()=>view.apply(w.packet(),1000*w.tick/w.hz)
    w.packet()
    view.apply(w.packet(p.id),0)
    const launch=w.startAt
    assert.equal(launch,(VOTE_SECONDS+2*INTRO_SECONDS+COUNTDOWN_SECONDS)*w.hz)
    assert.equal(w.status().remaining,HEAT)
    assert.equal(sample().pregame.remaining,VOTE_SECONDS)
    advance(w,VOTE_SECONDS*w.hz);receive()
    assert.equal(sample().pregame.phase,'opponents')
    assert.equal(sample().pregame.remaining,Math.round(INTRO_SECONDS*w.hz)/w.hz)
    advance(w,Math.round(INTRO_SECONDS*w.hz));receive()
    assert.equal(sample().pregame.phase,'team')
    advance(w,Math.floor(INTRO_SECONDS*w.hz));receive()
    assert.equal(sample().pregame.phase,'countdown')
    assert.equal(sample().pregame.remaining,COUNTDOWN_SECONDS)
    const pos=[p.x,p.z]
    w.command(p,1)
    assert.equal(p.queue.length,0)
    advance(w,COUNTDOWN_SECONDS*w.hz-1);receive()
    const f=sample()
    assert.deepEqual([f.me.x,f.me.z],pos)
    assert.equal(f.me.speed,0)
    assert.equal(f.trails.length,0)
    w.step();receive()
    assert.equal(sample().pregame,null)
    assert.equal(sample().remaining,HEAT)
    assert.equal(w.roundEnd-w.tick,HEAT*w.hz)
    assert.equal(p.shieldEnd-w.tick,Math.round(w.hz*p.stats.shield))
    if(w.ranked)assert.equal(w.duelEnd-w.tick,30*w.hz)
    assert.equal(w.vote(p,w.map),false)
    w.step()
    assert.deepEqual([p.x,p.z],[pos[0]+DX[p.dir],pos[1]+DZ[p.dir]])
    const late=w.addHuman(null,2)
    view.apply(w.packet(late.id),1000*w.tick/w.hz)
    assert.equal(sample().pregame,null)
    assert.equal(sample().map,w.map)
    assert.deepEqual(sample().obstacles,MAPS[w.map].obstacles)
    assert.equal(w.startAt,launch)
    assert.equal(w.tick,launch+1)
  }
})

test('fixed private maps skip the vote on every match and honor 1v1, 2v2 and 3v3 seats',()=>{
  for(const capacity of [2,4,6])for(const mode of TEAM_MODES){
    const map=capacity/2-1
    const w=new World(mode,{pregame:true,private:true,map,capacity})
    w.populate()
    for(let i=0;i<capacity;i++){
      const q=w.addHuman(null,i,0,0,2)
      assert.equal(q.team,i<capacity/2?2:1)
      assert.equal(w.riders.size,capacity)
      assert.equal([...w.riders.values()].filter(p=>p.team===1).length,capacity/2)
    }
    assert.equal(w.addHuman('Overflow'),null)
    assert.equal(w.status().capacity,capacity)
    assert.equal(w.pregame.phase,'opponents')
    assert.equal(w.map,map)
    assert.equal(w.startAt,12*w.hz)
    advance(w,w.startAt)
    w.finishMatch()
    advance(w,PODIUM*w.hz)
    assert.equal(w.pregame.phase,'countdown')
    assert.equal(w.map,map)
    assert.equal(w.startAt-w.tick,COUNTDOWN_SECONDS*w.hz)
  }
})

test('only a new match reopens voting, never an inter-round break or late join',()=>{
  const w=new World('multiplayer',{pregame:true})
  w.addHuman(null,1)
  advance(w,w.startAt)
  const stage=w.map
  w.finishHeat()
  advance(w,w.restartAt-w.tick)
  assert.equal(w.round,2)
  assert.equal(w.pregame,null)
  assert.equal(w.map,stage)
  w.finishMatch()
  advance(w,w.restartAt-w.tick)
  assert.equal(w.pregame.phase,'vote')
  assert.equal(w.round,1)
  const deadline=w.pregame.until
  advance(w,w.hz)
  const p=w.addHuman('Late')
  assert.equal(w.packet(p.id).pregame.until,deadline)
  assert.equal(w.pregame.until-w.tick,(VOTE_SECONDS-1)*w.hz)
})

test('last-match stats are rider-scoped and only visible during pregame',()=>{
  const w=new World('ctf',{pregame:true,map:1}),v=new View('ctf')
  const p=w.addHuman(null,1)
  advance(w,w.startAt)
  w.packet()
  v.apply(w.packet(p.id),0)
  p.matchKos=9;p.roundWins=2
  w.finishMatch()
  advance(w,w.restartAt-w.tick)
  const late=w.addHuman(null,5)
  v.apply(w.packet(),PODIUM*1000)
  assert.deepEqual([v.rows.get(p.id).lastKos,v.rows.get(p.id).lastWins],[9,2])
  assert.equal(v.rows.get(late.id).lastKos,0)
  assert.equal(w.packet().previous,undefined)
  assert.deepEqual(w.packet(late.id).previous[p.id],[9,2])
  advance(w,w.startAt-w.tick)
  v.apply(w.packet(),(PODIUM+12)*1000)
  assert.equal(v.rows.get(p.id).lastKos,undefined)
  assert.equal(v.rows.get(p.id).lastWins,undefined)
})

test('every static obstacle matches its displayed footprint, stops boosted bikes and blocks sight',()=>{
  for(const {id,obstacles} of MAPS){
    const w=new World('fast',{map:id})
    const p=w.join('Rider',0)
    for(const [x,z,width,depth] of obstacles){
      const left=x-(width-1)/2
      assert.equal(w.blocked[w.index(left,z)],1)
      assert.equal(w.blocked[w.index(left-1,z)],0)
      assert.equal(w.blocked[w.index(x,z+(depth-1)/2)],1)
      assert.equal(w.blocked[w.index(x,z+(depth+1)/2)],0)
      assert.equal(w.ray(left-2,z,1,10,p.id),1)
    }
    const [x,z,width]=obstacles[0]
    Object.assign(p,{x:x-(width-1)/2-2,z,dir:1,shieldEnd:w.hz,boostEnd:w.hz})
    w.step()
    assert.equal(p.deaths,1)
    assert.equal(p.kos,0)
  }
})

test('all map runways stay clear throughout the spawn shield even at top pace',()=>{
  for(const {id} of MAPS)for(const mode of ['hyper','frontline']){
    const w=new World(mode,{map:id})
    w.populate()
    for(const p of w.riders.values())for(let pass=0;pass<15;pass++){
      w.spawn(p)
      for(let i=0;i<=p.shieldEnd-w.tick;i++){
        assert.equal(w.blocked[w.index(p.x+DX[p.dir]*i,p.z+DZ[p.dir]*i)],0)
      }
    }
  }
})
