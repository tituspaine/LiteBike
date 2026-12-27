import test from 'node:test'
import assert from 'node:assert/strict'
import {Afterplay} from '../src/afterplay.js'
import {Arena,Room} from '../src/arena.js'
import {Ground,isGround} from '../src/ground.js'
import {World} from '../src/sim.js'
import {View} from '../src/net.js'

function make(mode,opts={}){
  const options={capacity:2,map:0,...opts}
  const room=new Room('code',()=>{},options)
  const Simulation=isGround(mode)?Ground:World
  const w=room.world=new Simulation(mode,options)
  const seats=[1,2].map(side=>{
    const p=w.addHuman(null,side,0,0,side)
    const s={p,seat:{side:p.team},tokens:20,refill:Date.now(),initial:true,seen:Date.now()}
    const ws={readyState:1,bufferedAmount:0,send:msg=>{s.message=JSON.parse(msg)}}
    room.clients.set(ws,s)
    return {ws,s,p,vote:command=>room.onMessage(ws,s,command)}
  })
  const [a,b]=seats
  function finish(team){
    const scores=team===1?[1,0]:team===2?[0,1]:[0,0]
    if(w.ground){w.scores=scores;w.finish()}
    else {w.roundWins=scores;w.finishMatch()}
    room.afterplay.begin(w)
    room.broadcast(Date.now())
  }
  function restart(){
    w.tick=(w.ground?w.until:w.restartAt)-1
    room.afterplay.before(w,room.clients)
    w.step()
    room.afterplay.begin(w)
    room.broadcast(Date.now())
  }
  return {room,w,a,b,finish,restart}
}

test('team series count each result once and restrict the next map to the opposite captain',()=>{
  for(const mode of ['war','strike','outpost','snipers','relay']){
    const {room,w,a,b,finish,restart}=make(mode,{series:true,private:true,openingSide:1})
    finish(1)
    assert.deepEqual(a.s.message.afterplay,b.s.message.afterplay)
    const first=room.afterplay.packet(w).set
    assert.deepEqual(first.score,[1,0])
    assert.equal(first.pick,2);assert.equal(first.captain,b.p.id)
    a.vote('Y2')
    assert.equal(room.afterplay.packet(w).set.next,1)
    b.vote('Y2')
    b.vote('Y0')
    for(let n=0;n<20;n++)room.afterplay.begin(w)
    assert.deepEqual(room.afterplay.packet(w).set.score,[1,0])
    assert.equal(room.afterplay.packet(w).set.next,2)
    a.vote('YX');b.vote('YX')
    restart()
    assert.equal(w.map,2)
    assert.equal(a.p.team,1)
    assert.equal(b.s.message.afterplay.set.game,2)
    if(w.ground)w.phase='live'
    finish(2)
    const second=room.afterplay.packet(w).set
    assert.deepEqual(second.score,[1,1]);assert.equal(second.pick,1)
    a.vote('Y1')
    restart()
    assert.equal(w.map,1)
    if(w.ground)w.phase='live'
    finish(2)
    const third=room.afterplay.packet(w).set
    assert.deepEqual(third.score,[1,2]);assert.equal(third.complete,true)
    a.vote('YX');b.vote('YX')
    restart()
    assert.equal(a.s.seat.side,2);assert.equal(b.s.seat.side,1)
    assert.deepEqual(room.afterplay.packet(w).set.score,[0,0])
    assert.equal(room.afterplay.packet(w).set.game,1)
  }
})

test('a sweep ends a series early, but a drawn map does not create phantom wins',()=>{
  const {room,w,finish,restart}=make('ctf',{series:true,private:true})
  finish(1);restart();finish(1)
  assert.deepEqual(room.afterplay.packet(w).set.score,[2,0])
  assert.equal(room.afterplay.packet(w).set.complete,true)
  restart();finish(0);restart();finish(0);restart();finish(0)
  const draw=room.afterplay.packet(w).set
  assert.equal(draw.complete,true)
  assert.deepEqual(draw.score,[0,0])
})

test('a skill hint updates the next bot lineup only in the results window',()=>{
  for(const mode of ['war','relay']){
    const {w,a,b,finish,restart}=make(mode,{capacity:6})
    if(w.ground)w.populate()
    const experts=()=>[...w.riders.values()].filter(p=>p.skill==='ace').length
    a.vote('YD3')
    assert.equal(a.p.botBand,0)
    assert.equal(experts(),0)
    finish(1)
    a.vote('YD3');b.vote('YD3')
    assert.equal(experts(),0)
    restart()
    assert.equal(experts(),4)
  }
})

test('one player cannot force a rematch, transfer another human or reserve a room',()=>{
  for(const mode of ['war','strike']){
    const {room,w,a,b,finish,restart}=make(mode)
    a.vote('YX');b.vote('YR')
    assert.equal(room.afterplay.packet(w),undefined)
    finish(1)
    const key=w.ground?'until':'restartAt'
    const original=w[key]
    a.vote('YR');a.vote('YR');a.vote('YK');a.vote('YX')
    assert.equal(w[key],original)
    assert.deepEqual(room.afterplay.packet(w).paired,[])
    assert.deepEqual(room.afterplay.packet(w).ready,[a.p.id])
    b.vote('YR')
    assert.equal(w[key],w.tick+Math.ceil(w.hz*1.5))
    restart()
    assert.equal(room.afterplay.locked,false)
    assert.equal(b.p.team,2)
    assert.equal(a.p.team,1)
    if(w.ground)w.phase='live'
    finish(2)
    a.vote('YX');a.vote('YK');b.vote('YX');b.vote('YK')
    assert.deepEqual(room.afterplay.packet(w).paired,[a.p.id,b.p.id])
    restart()
    assert.equal(a.p.team,2);assert.equal(b.p.team,1)
    assert.equal(room.afterplay.locked,true)
    if(w.ground)w.phase='live'
    finish(1);restart()
    assert.equal(room.afterplay.locked,false)
  }
})

test('a switch with a bot keeps both rosters full and updates the bike view without doubling human count',()=>{
  const {room,w,a,b,finish,restart}=make('war',{capacity:4})
  const view=new View('war')
  finish(2);view.apply(a.s.message,0)
  a.vote('YX')
  assert.ok(room.afterplay.packet(w).paired.includes(a.p.id))
  restart()
  view.apply(a.s.message,1500)
  assert.equal(view.humans,2)
  assert.equal(view.rows.get(a.p.id).team,2)
  assert.equal(view.rows.get(b.p.id).team,2)
  assert.equal(view.players.filter(p=>p.team===2).length,2)
  assert.equal(view.players.filter(p=>p.team===1).length,2)
})

test('cycle through a vote and short countdown on a rematch, keeping a full play clock',()=>{
  const w=new World('hardpoint',{pregame:true})
  w.populate()
  while(w.pregame)w.step()
  w.finishMatch()
  while(w.result)w.step()
  assert.equal(w.pregame.phase,'vote')
  while(w.pregame.phase==='vote')w.step()
  assert.equal(w.pregame.phase,'countdown')
  while(w.pregame)w.step()
  assert.equal(w.roundEnd-w.tick,180*w.hz)
})

test('objectives beat round counts and rounds beat KO totals on tied points',()=>{
  for(const mode of ['hardpoint','frontline','ctf']){
    const w=new World(mode)
    w.roundWins=[0,3]
    w.matchKills=[4,18]
    w.pastScores=[12,13]
    w.objective.scores=[3,1]
    w.finishMatch()
    assert.equal(w.result.team,1)
    w.resetRound()
    w.roundWins=[3,2]
    w.matchKills=[1,200]
    w.finishMatch()
    assert.equal(w.result.team,1)
  }
})
test('relay and the training range cannot consume public matchmaking seats',async()=>{
  for(const mode of ['range','relay']){
    const arena=new Arena()
    const response=await arena.fetch(new Request('https://example.org/play?mode='+mode,{headers:{Upgrade:'websocket'}}))
    assert.ok(response.status>=400)
    assert.equal(arena.rooms.size,0)
  }
  const board=new Afterplay()
  assert.equal(board.locked,false)
})
