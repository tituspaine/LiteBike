import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Social} from '../src/social.js'

function rider(t,id,other) {
  const calls=[]
  const social=Object.assign(Object.create(Social.prototype),{
    available:true,me:{id},people:[{id:other}],profile:{},ignored:new Set(),
    dialog:{open:true},render(){},voice(){},calls,
    game:{signal(to,payload){calls.push({to,payload});return true}}
  })
  t.after(()=>clearTimeout(social.s?.tid))
  return social
}

test('crossed private invites converge on one pending invitation and require acceptance',t=>{
  const a=rider(t,1,2),b=rider(t,2,1)
  a.invite(b.me)
  b.invite(a.me)
  b.receive(1,a.calls[0].payload)
  a.receive(2,b.calls[0].payload)
  assert.equal(a.s.phase,'waiting')
  assert.equal(b.s.phase,'invite')
  assert.equal(a.s.token,b.s.token)
  assert.deepEqual([a.calls.length,b.calls.length],[1,1])
  b.finish()
  a.receive(2,b.calls[1].payload)
  assert.equal(a.s,null)
  assert.equal(b.s,null)
})

test('busy replies dismiss only the matching invite and leave an active call alone',t=>{
  const a=rider(t,1,2),b=rider(t,2,1)
  const current=b.s={phase:'connected',peer:{id:3},token:'x'.repeat(24)}
  a.invite(b.me)
  b.receive(1,a.calls[0].payload)
  assert.equal(b.s,current)
  const reply=b.calls[0].payload
  assert.equal(reply.type,'busy')
  a.receive(3,reply)
  a.receive(2,{...reply,token:'z'.repeat(24)})
  assert.equal(a.s.phase,'waiting')
  a.receive(2,reply)
  assert.equal(a.s,null)
})

test('master mute releases capture, sender and analyzer and silences incoming audio',t=>{
  const a=rider(t,1,2)
  const events=[]
  const s=a.s={
    phase:'connected',level:5,sound:true,audio:{muted:false},
    track:{stop(){events.push('stopped')}},
    sender:{async replaceTrack(track){events.push(track)}},
    meter:{context:{async close(){events.push('closed')}}}
  }
  a.silence()
  assert.deepEqual(events,['stopped',null,'closed'])
  assert.equal(a.isAudible(),false)
  assert.equal(s.audio.muted,true)
  assert.equal(s.level,0)
  assert.equal(s.meter,null)
})
