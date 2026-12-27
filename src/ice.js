// Optional Cloudflare Realtime relay. The application key stays in a secret
// binding. Only accepted peers get short-lived, per-seat credentials, over
// their existing game socket. No IP, account, room or chat data is submitted.
const valid=t=>typeof t==='string'&&/^[A-Za-z0-9+/]{24}$/.test(t)
const seat=s=>s.seat||s
const lifetime=900
export function pairSignal(a,b,p,now){
  if(!valid(p?.token))return
  const x=seat(a),y=seat(b)
  if(p.type==='ask'){
    x.invite={to:b.p.id,token:p.token,until:now+35000}
  }else if(p.type==='ok'){
    const q=y.invite
    if(q?.to!==a.p.id||q.token!==p.token||q.until<now)return
    y.invite=null
    x.call={to:b.p.id,token:p.token};y.call={to:a.p.id,token:p.token}
  }else if(p.type==='end'||p.type==='busy'){
    for(const [who,id] of [[x,b.p.id],[y,a.p.id]])for(const k of ['invite','call'])
      if(who[k]?.to===id&&who[k].token===p.token)who[k]=null
  }
}
export function provider(secret,request=fetch){
  if(typeof secret!=='string')return
  let key
  try{key=JSON.parse(secret)}catch{return}
  if(!/^[0-9a-f]{32}$/i.test(key?.uid)||!key.secret)return
  return async()=>{
    const r=await request('https://rtc.live.cloudflare.com/v1/turn/keys/'+key.uid+'/credentials/generate-ice-servers',{
      method:'POST',headers:{Authorization:'Bearer '+key.secret,'Content-Type':'application/json'},
      body:JSON.stringify({ttl:lifetime}),signal:AbortSignal.timeout(2400)
    })
    if(!r.ok)return []
    const {iceServers}=await r.json()
    const servers=[]
    for(const server of iceServers){
      if(!server.username||!server.credential)continue
      // Drop port 53, blocked by some browsers. Keep UDP and TCP/TLS.
      const urls=[].concat(server.urls).filter(s=>/^turns?:turn\.cloudflare\.com:(3478|5349|443|80)(\?transport=(tcp|udp))?$/.test(s))
      if(urls.length)servers.push({urls,username:server.username,credential:server.credential})
    }
    return servers
  }
}
export async function grant(room,ws,state,p,now){
  const peer=room.clients.get(room.peers.get(p?.to))
  if(!room.relayKey||!peer||!valid(p?.token)||state===peer)return
  const user=seat(state),other=seat(peer)
  const allowed=()=>user.call?.to===peer.p.id&&user.call.token===p.token&&
    other.call?.to===state.p.id&&other.call.token===p.token
  if(!allowed())return
  // One outstanding request per seat, cache only in volatile match memory.
  if(!user.ice||now>user.ice.refresh){
    // Limit repeated seat changes too. A six-seat room normally needs a
    // burst of six, then one refresh per participant every 12.5 minutes.
    room.grants=Math.min(12,(room.grants??12)+(now-(room.lastGrant??now))/15000)
    room.lastGrant=now
    if(room.grants<1)return
    room.grants--
    const lease=user.ice={refresh:now+10000}
    lease.data=Promise.resolve().then(()=>room.relayKey()).then(servers=>{
      if(servers.length)lease.refresh=now+90000
      return servers
    }).catch(()=>[])
  }
  const servers=await user.ice.data
  if(!allowed()||room.clients.get(ws)!==state||room.clients.get(room.peers.get(peer.p.id))!==peer)return
  try{ws.send('J'+JSON.stringify({token:p.token,servers}))}catch{}
}
