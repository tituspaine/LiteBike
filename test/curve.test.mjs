import test from 'node:test'
import assert from 'node:assert/strict'
import {World,MODES} from '../src/sim.js'
import {Ground} from '../src/ground.js'
import {Room} from '../src/arena.js'
import {turnRate,wrap} from '../src/heading.js'

const ranks=['Bronze','Silver','Gold','Platinum','Apex']
const change=(a,b)=>Math.abs(wrap(b-a+2)-2)
function seeded(t){
  let seed=31
  t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32))
}

test('bot steering obeys the player turn limit across Ride playlists, ranks and mounted Relay',t=>{
  seeded(t)
  for(const mode of [...Object.keys(MODES),'relay'])for(const [i,botRank] of ranks.entries()){
    const Game=mode==='relay'?Ground:World
    const w=new Game(mode,{botRank,map:i%3,private:true,pregame:false})
    w.populate()
    w.addHuman(null,0,0,0,1)
    const bots=[...w.riders.values()].filter(p=>p.bot)
    const mounted=p=>w.ground?p.hp&&p.bike:w.alive(p)
    let turning=0
    for(let tick=0;tick<w.hz*8&&!w.result;tick++){
      const before=bots.map(p=>mounted(p)?p.dir:null)
      w.step()
      for(const [j,p] of bots.entries()){
        if(before[j]==null||!mounted(p))continue
        const delta=change(before[j],p.dir)
        const limit=w.ground?(w.tick<p.boostUntil?2.2:2.8)/w.hz:turnRate(w.hz)
        assert.ok(delta<=limit+.00000051,`${mode} ${botRank} bot ${p.id} turned by ${delta} on tick ${tick}`)
        if(delta>0)turning++
      }
    }
    assert.ok(turning>10,`${mode} ${botRank} bots must actively steer`)
  }
})

test('boosted bots avoid a post on the inside bend before reaching the edge',t=>{
  seeded(t)
  for(const mode of ['easy','multiplayer','fast','hyper']){
    const w=new World(mode),p=w.join(null,0,true)
    const radius=Math.ceil(2/(Math.PI*turnRate(w.hz)))
    Object.assign(p,{dir:0,x:0,z:-w.size+2*(radius+4),shieldEnd:0,nextThink:0,skill:'novice',boostEnd:w.hz*2})
    // Straight ahead and both side rays are clear of the post.
    for(let x=-6;x<0;x++)w.blocked[w.index(x,p.z-radius)]=1
    for(let tick=0;tick<Math.ceil(1/turnRate(w.hz))+1;tick++){
      const dir=p.dir
      w.step()
      assert.ok(w.alive(p),mode)
      assert.ok(change(dir,p.dir)<=turnRate(w.hz)+.00000051,mode)
    }
    assert.ok(p.x>0&&Math.abs(p.dir-1)<.001,mode)
  }
})

test('novices let new riders leave spawn before cutting across their lane',t=>{
  seeded(t)
  const w=new World('multiplayer',{capacity:2,botRank:'Bronze'})
  w.populate()
  const human=w.addHuman(null,0)
  const bot=[...w.riders.values()].find(p=>p.bot)
  Object.assign(human,{x:0,z:-12,dir:0})
  Object.assign(bot,{x:0,z:0,dir:0,shieldEnd:0})
  w.tick=human.shieldEnd+w.hz
  w.driveBot(bot)
  assert.equal(bot.hunt,0)
  w.tick+=w.hz
  w.driveBot(bot)
  assert.equal(bot.hunt,human.id)
})

test('a stand-in cannot inherit or request legacy instant turns',t=>{
  seeded(t)
  const room=new Room(),w=room.world=new World('multiplayer')
  const p=w.join(null,0)
  assert.ok(w.command(p,1))
  room.substitute(p,true)
  assert.equal(p.queue.length,0)
  assert.equal(w.command(p,1),false)
  assert.equal(w.command(p,-1),false)
  const before=p.dir
  w.step()
  assert.ok(change(before,p.dir)<=turnRate(w.hz)+.00000051)
  room.substitute(p,false)
  assert.ok(w.command(p,-1))
})
