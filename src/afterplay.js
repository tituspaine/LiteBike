// A series only lives as long as its room. Clients send choices, never scores,
// player IDs or team assignments. The last simulation tick applies the votes.
export const ended=w=>w.ground?w.phase==='end':w.result?.phase==='podium'
export function shorten(w,ticks){
  const key=w.ground?'until':'restartAt'
  w[key]=Math.min(w[key],w.tick+ticks)
}
export function trade(w,a,b){
  if(!a?.team||!b?.team||a.team===b.team)return
  const team=a.team
  a.team=b.team;b.team=team
  if(!w.ground){w.updateSeat(a);w.updateSeat(b)}
}
const toggle=(set,n)=>set.has(n)?set.delete(n):set.add(n)
const people=w=>[...w.riders.values()].filter(p=>!p.bot)

export class Afterplay {
  constructor(options={}){
    this.private=!!options.private
    this.series=!!options.series
    this.first=options.openingSide===2?2:1
    this.locked=false
    this.finals=false
    this.game=1
    this.score=[0,0]
  }
  begin(w){
    if(!ended(w)||this.finals)return
    this.finals=true
    this.ready=new Set()
    this.keep=new Set()
    this.swap=new Set()
    if(!this.series)return
    const side=w.ground?w.winner:w.result.team
    if(side===1||side===2)this.score[side-1]++
    this.complete=this.game>=3||Math.max(...this.score)===2
    this.pick=this.complete?this.first:this.game===1?3-this.first:this.first
    this.next=(w.map+1)%3
  }
  captain(w){
    const list=people(w)
    if(!list.length)return 0
    return list.find(p=>p.team===this.pick)?.id||0
  }
  request(w,p,command){
    if(!ended(w)||p.bot||w.riders.get(p.id)!==p)return
    this.begin(w)
    if(/^YD[0-3]$/.test(command)){
      p.botBand=+command[2]
    }else if(command==='YR'){
      this.ready.add(p.id)
      if(people(w).every(q=>this.ready.has(q.id)))shorten(w,Math.ceil(w.hz*1.5))
    }else if(command==='YK'&&!this.private){
      toggle(this.keep,p.id)
    }else if(command==='YX'&&p.team&&(!this.series||this.complete)){
      toggle(this.swap,p.id)
    }else if(/^Y[012]$/.test(command)&&this.series&&this.captain(w)===p.id&&+command[1]!==w.map){
      this.next=+command[1]
    }
  }
  trades(w){
    const list=[...w.riders.values()]
    // Pair willing human opponents first. Only the remaining volunteers
    // can trade with a computer. No uninvolved human ever changes sides.
    const queue=side=>list.filter(p=>p.team===side&&this.swap.has(p.id))
    const a=queue(1),b=queue(2),pairs=[]
    while(a.length&&b.length)pairs.push([a.shift(),b.shift()])
    const rest=a.length?a:b
    const bots=list.filter(p=>p.bot&&!p.reserved&&p.team!==rest[0]?.team)
    while(rest.length&&bots.length)pairs.push([rest.shift(),bots.shift()])
    return pairs
  }
  packet(w){
    if(!this.finals&&!this.series)return
    const data={}
    if(this.series)data.set={game:this.game,score:[...this.score],complete:!!this.complete}
    if(this.finals){
      const humans=people(w).map(p=>p.id)
      const voters=set=>humans.filter(id=>set.has(id))
      Object.assign(data,{private:this.private,ready:voters(this.ready),keep:voters(this.keep),swap:voters(this.swap),
        paired:this.trades(w).flatMap(pair=>pair.map(p=>p.id))})
      if(this.series)Object.assign(data.set,{pick:this.pick,captain:this.captain(w),next:this.next})
    }
    return data
  }
  // Called by the room directly before the step that restores spawn points.
  before(w,clients){
    if(!ended(w))return
    this.begin(w)
    if(w.tick+1<(w.ground?w.until:w.restartAt))return
    const list=people(w)
    this.locked=!this.private&&list.length>1&&list.every(p=>this.keep.has(p.id))
    for(const [a,b] of this.trades(w))trade(w,a,b)
    for(const {p,seat} of clients.values())if(seat)seat.side=p.team
    if(this.series){
      w[w.ground?'fixed':'fixedMap']=this.next
      if(this.complete){
        this.score=[0,0];this.game=1;this.complete=false
      }else this.game++
    }
    this.finals=false
  }
}
