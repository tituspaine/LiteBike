import {isGround} from './ground.js'
import {sites} from './space-kit.js'
import { MAPS } from './prematch.js'
import { TEAM_MODES } from './sim.js'

// A lobby holds only an ephemeral socket and pilot numbers. The private
// launch ticket stays in this tab and never appears in a shared link or chat.
export function staging({profile,modes,names,current,launch,invite,share,notify}){
  const modal=document.createElement('dialog')
  modal.id='staging'
  modal.setAttribute('aria-labelledby','stageTitle')
  modal.innerHTML=`
  <div class="pt-head">
    <svg aria-hidden="true"><use href="#mark"/></svg>
    <h2 id="stageTitle">Match lobby</h2>
    <span class="pt-count"></span>
    <button class="pt-close" aria-label="Close lobby"><span hidden>Leave</span><svg><use href="#close"/></svg></button>
  </div>
  <div class="pt-body">
    <div class="pt-config">
      <div class="pt-kind" role="group" aria-label="Room type">
        <button data-kind="private">Private room</button>
        <button data-kind="clan">Clan series</button>
      </div>
      <div class="pt-options">
        <label>MODE<select class="pt-mode"></select></label>
        <label>TARGET RANK<select class="pt-rank"></select></label>
      </div>
      <div class="pt-options">
        <label>MAP<select class="pt-map"><option value="vote">Player vote</option></select></label>
        <label>MATCH SIZE<select class="pt-capacity"></select></label>
      </div>
      <div class="pt-side" role="group" aria-label="Your team">
        <div class="pt-caption">YOUR TEAM</div>
        <div class="pt-choices"><button data-side="0">Auto</button><button data-side="1">Dawn</button><button data-side="2">Dusk</button></div>
      </div>
      <div class="pt-invites" hidden>
        <div class="pt-caption">INVITE RIDERS</div>
        <div class="pt-choices"><button class="pt-share">Share link</button><button class="pt-clan">Clan chat</button><button class="pt-world">World chat</button></div>
      </div>
    </div>
    <div class="pt-join">
      <div class="pt-caption">JOIN AN EXISTING ROOM</div>
      <form>
        <input type="text" maxlength="320" placeholder="Paste room link or code" aria-label="Room link or code" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
        <button>Join</button>
      </form>
      <p>Invite riders after creating a room. AI fills open seats. Choose a racing or Space War playlist. Team modes support 1v1, 2v2 and 3v3.</p>
      <p class="pt-policy">Anyone with the link can join. Rank is a preference.</p>
    </div>
    <div class="pt-grid" hidden>
      <div class="pt-caption">STARTING GRID <span></span></div>
      <ol></ol>
    </div>
  </div>
  <div class="pt-bottom">
    <div class="pt-words">
      <div class="pt-status" role="status"></div>
      <span class="pt-rotate">Turn your phone sideways before you’re ready.</span>
    </div>
    <button class="pt-action"></button>
  </div>`
  document.body.append(modal)
  const el=q=>modal.querySelector(q)
  const mode=el('.pt-mode'),rank=el('.pt-rank'),action=el('.pt-action')
  const stage=el('.pt-map'),capacity=el('.pt-capacity')
  const teams=['Auto','Dawn','Dusk']
  for(const {id,name} of MAPS)stage.add(new Option(name,String(id)))
  for(const size of [2,4,6])capacity.add(new Option('',String(size)))
  const selectedMap=()=>stage.value==='vote'?null:Number(stage.value)
  const seats=Array.from({length:6},()=>{
    const row=document.createElement('li')
    row.innerHTML='<i></i><b></b><span></span><small></small><select hidden></select>'
    const assignment=row.lastElementChild
    teams.forEach((team,i)=>assignment.add(new Option(team,String(i))))
    assignment.onchange=()=>send({type:'side',id:Number(assignment.dataset.id),side:Number(assignment.value)})
    el('ol').append(row)
    return row.children
  })
  modes.forEach((m,i)=>{
    if(m==='range')return
    const title=m==='relay'?'Relay':isGround(m)?'Space War · '+names[i].replace(' 3v3',''):names[i]
    mode.add(new Option(title,m))
  })
  for(const r of ['Any','Bronze','Silver','Gold','Platinum','Apex'])rank.add(new Option(r,r))
  let socket=null, state=null, code='',kind='private',side=0, timer, pulse, pending=false
  const valid=/^[a-f0-9]{32}$/
  const teamMode=()=>TEAM_MODES.includes(mode.value)
  const roomLink=()=>location.origin+'/#party='+code
  function message(text,warning=false){
    const n=el('.pt-status')
    n.textContent=text
    n.classList.toggle('pt-alert',warning)
  }
  function stop(){
    clearTimeout(timer);clearInterval(pulse)
    const ws=socket
    socket=null;state=null;pending=false
    if(ws)ws.close(1000)
  }
  function close(){
    stop()
    if(modal.open)modal.close()
  }
  function render(){
    const live=!!state, host=state?.me===state?.host, players=state?.players||[]
    const me=players.find(p=>p.id===state.me)
    if(live){
      kind=state.kind
      mode.value=state.mode;rank.value=state.rank
      stage.value=state.map??'vote'
      capacity.value=state.capacity
      side=me?.side||0
    }
    const space=isGround(mode.value)
    stage.options[0].text=space?'Random sector':'Player vote'
    for(const m of MAPS)stage.options[m.id+1].text=space?sites[m.id]:m.name
    const clan=kind==='clan'
    for(const option of mode.options)option.disabled=clan&&!TEAM_MODES.includes(option.value)
    if(clan)stage.options[0].text='Random opener'
    el('.pt-join p').textContent=clan?'Challenge a clan to a best-of-three series. Choose the opener, then the other side picks first. The first connected player on each side is captain.':'Share an invitation after creating a room. AI fills open seats. Choose 1v1, 2v2 or 3v3 for team play.'
    el('.pt-policy').textContent='Anyone with the link can join. '+(mode.value==='easy'?'Easy always uses novice bots.':'Rank sets bot difficulty. Any adapts to your group.')
    const team=teamMode(),total=Number(capacity.value)
    const counts=[0,0,0]
    for(const p of players)counts[p.side]++
    const full=s=>s!==0 && counts[s]>=total/2
    for(const option of capacity.options){
      const n=Number(option.value)
      option.text=team?n/2+'v'+n/2:n+(space?' players':' riders')
      option.disabled=n<players.length
    }
    const locked=pending||(live&&!host)
    mode.disabled=rank.disabled=stage.disabled=capacity.disabled=locked
    el('.pt-kind').hidden=live
    el('.pt-side').hidden=!team
    el('.pt-invites').hidden=!live
    el('.pt-join').hidden=live
    el('.pt-grid').hidden=!live
    el('.pt-close span').hidden=!live
    el('.pt-close').setAttribute('aria-label',live?'Leave room':'Close lobby')
    el('#stageTitle').textContent=live?(clan?'Clan series':'Private room'):'Match lobby'
    el('.pt-count').textContent=live?(host?'HOST':'GUEST')+'  /  '+players.length+' OF '+total:''
    for(const b of modal.querySelectorAll('[data-kind]')){
      b.setAttribute('aria-pressed',String(b.dataset.kind===kind))
      b.disabled=pending
    }
    for(const b of modal.querySelectorAll('[data-side]')){
      const choice=Number(b.dataset.side)
      b.setAttribute('aria-pressed',String(choice===side))
      b.disabled=pending||choice!==side&&full(choice)
    }
    el('input').disabled=el('form button').disabled=pending
    if(!live){
      action.textContent=pending?'CONNECTING…':'CREATE ROOM'
      action.disabled=pending
      message(pending?'Connecting to the grid…':clan?'Best of three · Alternating map picks.':'Host a race or join with a link.')
      return
    }
    const waiting=players.filter(p=>p.id!==state.host&&!p.ready).length
    el('.pt-grid .pt-caption span').textContent=players.length+' LIVE  /  '+(total-players.length)+' AI'
    const occupied=[0,0,0]
    for(const p of players)occupied[p.team]++
    seats.forEach(([idx,alias,tag,ready,assignment],i)=>{
      const row=idx.parentNode
      row.hidden=i>=total
      if(row.hidden)return
      const p=players[i], mine=p?.id===state.me, leader=p?.id===state.host
      row.className=p?mine?'pt-mine':'':'pt-empty'
      idx.textContent='0'+(i+1)
      alias.textContent=p?(mine?'You':'Pilot '+String(p.id).slice(-4))+(leader?' · Host':''):'Open seat'
      const actual=team?(p?.team||(occupied[1]<=occupied[2]?1:2)):0
      if(!p)occupied[actual]++
      assignment.hidden=!team || !p || !host || mine
      if(!assignment.hidden){
        assignment.dataset.id=p.id
        assignment.dataset.team=actual
        assignment.setAttribute('aria-label','Assign '+alias.textContent+' team')
        assignment.options[0].text=p.side?'Auto':teams[actual]+' · Auto'
        for(const opt of assignment.options)opt.disabled=+opt.value!==p.side && full(+opt.value)
        assignment.value=p.side
        assignment.disabled=pending
      }
      tag.hidden=!assignment.hidden||!team
      tag.textContent=teams[actual]
      tag.dataset.team=actual
      ready.textContent=p?(leader||p.ready?'Ready':'Waiting'):'AI fill'
      ready.className=p&&(leader||p.ready)?'pt-check':''
    })
    el('.pt-clan').hidden=!profile.clan
    for(const b of modal.querySelectorAll('.pt-invites button'))b.disabled=pending||players.length===total
    action.textContent=host?(clan?'START SERIES':players.length===1?'START WITH AI':'START MATCH'):(me?.ready?'CANCEL READY':'READY UP')
    action.disabled=pending||host&&waiting>0
    message(host?(waiting?'Waiting for '+waiting+(waiting===1?' rider.':' riders.'):players.length===total?'Full grid. Everyone is ready.':'All riders ready. Open seats go to AI.'):
      (me?.ready?'Ready. Waiting for the host.':'Confirm when you’re ready to play.'))
  }
  function failed(text){
    stop()
    render()
    message(text,true)
  }
  function send(payload){
    if(socket?.readyState!==WebSocket.OPEN)return false
    socket.send(JSON.stringify(payload));return true
  }
  function connect(value){
    if(socket||pending)return
    const create=!value
    code=value||crypto.randomUUID().replaceAll('-','')
    if(!valid.test(code)){message('Enter a complete room link or code.',true);return}
    const url=new URL('/party',location.origin)
    url.protocol=location.protocol==='https:'?'wss:':'ws:'
    url.searchParams.set('party',code)
    if(create){
      url.searchParams.set('create','1')
      url.searchParams.set('kind',kind)
      url.searchParams.set('mode',mode.value)
      url.searchParams.set('rank',rank.value)
      url.searchParams.set('map',stage.value)
      url.searchParams.set('capacity',capacity.value)
    }
    let ws
    try {ws=socket=new WebSocket(url)} catch {failed('Could not reach the lobby. Please try again.');return}
    pending=true
    render()
    timer=setTimeout(()=>failed('No reply from the lobby. Try again.'),12000)
    ws.onclose=()=>{
      if(socket!==ws)return
      failed(state?'Connection lost. Use the room link to return.':'Room full, closed or unavailable.')
    }
    ws.onmessage=e=>{
      if(socket!==ws)return
      let packet
      try {packet=JSON.parse(e.data)}catch{return}
      if(packet.type==='error'){
        if(!state){failed(packet.message||'Room unavailable.');return}
        clearTimeout(timer);pending=false;render();message(packet.message||'Try again.',true)
      }else if(packet.type==='state'){
        const first=!state
        clearTimeout(timer)
        pending=false;state=packet
        const preferred=side
        render()
        if(first){
          pulse=setInterval(()=>{if(ws.readyState===WebSocket.OPEN)ws.send('?')},25000)
          if(preferred && teamMode() && preferred!==side && !el('[data-side="'+preferred+'"]').disabled)
            send({type:'side',side:preferred})
        }
      }else if(packet.type==='launch'&&valid.test(packet.ticket)&&modes.includes(packet.mode)){
        const match={party:code,ticket:packet.ticket,mode:packet.mode,capacity:packet.capacity,map:packet.map}
        close()
        launch(match)
      }
    }
  }
  function open(value){
    stop()
    mode.value=current()==='range'?'outpost':modes.includes(current())?current():'multiplayer'
    kind='private';rank.value='Any';stage.value='vote';capacity.value=6
    side=profile.warSide===1||profile.warSide===2?profile.warSide:0
    el('input').value=''
    render()
    if(!modal.open)modal.showModal()
    modal.scrollTop=0
    if(value)connect(String(value).trim().toLowerCase())
  }
  el('.pt-close').onclick=close
  modal.oncancel=e=>{e.preventDefault();close()}
  modal.onclose=()=>{if(!modal.open)stop()}
  el('form').onsubmit=e=>{
    e.preventDefault()
    const raw=el('input').value.trim()
    const val=(raw.includes('#party=')?raw.slice(raw.indexOf('#party=')+7):raw).trim().toLowerCase()
    if(!valid.test(val)){message('Paste the full invitation link or 32-character code.',true);return}
    connect(val)
  }
  for(const b of modal.querySelectorAll('[data-kind]'))b.onclick=()=>{
    kind=b.dataset.kind
    if(kind==='clan'&&!teamMode())mode.value=isGround(mode.value)?'outpost':'war'
    render()
  }
  for(const b of modal.querySelectorAll('[data-side]'))b.onclick=()=>{
    side=+b.dataset.side
    if(state)send({type:'side',side})
    else render()
  }
  mode.onchange=rank.onchange=stage.onchange=capacity.onchange=()=>{
    if(state)send({type:'set',mode:mode.value,rank:rank.value,map:selectedMap(),capacity:Number(capacity.value)})
    else render()
  }
  el('.pt-share').onclick=async()=>{
    try {await share(roomLink())}
    catch(err){if(err.name!=='AbortError')message('Unable to share. Try using chat.',true)}
  }
  for(const scope of ['world','clan']){
    el('.pt-'+scope).onclick=()=>{
      if(!state||pending)return
      if(scope==='clan'&&!profile.clan){message('Join a clan first.',true);return}
      invite(scope,{code,mode:state.mode,rank:state.rank,kind:state.kind,capacity:state.capacity,map:state.map})
    }
  }
  action.onclick=()=>{
    if(!state){connect();return}
    const me=state.players.find(p=>p.id===state.me)
    if(!me)return
    if(state.me===state.host){
      if(send({type:'start'})){
        pending=true;render();message('Starting the match…')
        timer=setTimeout(()=>failed('The start timed out. Rejoin with the link.'),12000)
      }
    }else send({type:'ready',ready:!me.ready})
  }
  return {open,close}
}
