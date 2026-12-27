import {modeOf} from './sim.js'
export {Arena} from './arena.js'
// Bundler injects a dictionary of gzip-encoded assets. This single Worker
// has no dependency on a third party CDN, database, or off-device profile.
const assets=__ASSETS__
const common={
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
 'Permissions-Policy':'microphone=(self), camera=(), geolocation=()',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'
}
const decoded=new Map()
export default {
  async fetch(req,env) {
    let url=new URL(req.url),path=url.pathname
    if(!['GET','HEAD'].includes(req.method))return new Response('GET required',{status:405})
    // Use a single origin for device profiles on the custom domain.
    // Preserve the legacy Workers URL so returning riders keep their data.
    if (url.hostname==='www.bikerlite.com' || url.hostname==='bikerlite.com' && url.protocol==='http:') {
      url.protocol='https:';url.host='bikerlite.com';url.port=''
      return Response.redirect(url.href,308)
    }
    if(path==='/day'){
      const challenge=url.searchParams.get('nonce')||''
      if(!/^[a-f0-9-]{36}$/.test(challenge))return new Response(null,{status:400})
      return Response.json({day:Math.floor(Date.now()/86400000),challenge},{headers:{...common,'Cache-Control':'no-store'}})
    }
    if(path==='/play'||path==='/party'||path==='/chat'||path==='/status'){
      if(path!=='/status'){
        if(req.headers.get('Origin')!==url.origin)return new Response('Origin mismatch',{status:403})
        if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426})
      }
      if(path==='/chat'){
        const channel=url.searchParams.get('channel')||'world'
        if(!/^(world|[a-f0-9]{64})$/.test(channel))return new Response('Bad channel',{status:400})
        return env.GAME.get(env.GAME.idFromName('chat-'+channel)).fetch(req)
      }
      if(path==='/party'||path==='/play'&&url.searchParams.has('party')){
        const code=url.searchParams.get('party')||''
        if(!/^[a-f0-9]{32}$/.test(code))return new Response('Invalid room',{status:400})
        return env.GAME.get(env.GAME.idFromName('party-'+code),{locationHint:'enam'}).fetch(req)
      }
      const mode=modeOf(url.searchParams.get('mode'))
      const stub=env.GAME.get(env.GAME.idFromName('grid-1-'+mode),{locationHint:'enam'})
      return stub.fetch(req)
    }
    if(!Object.hasOwn(assets,path))return new Response('Not found',{status:404})
    const [type,data,tag]=assets[path]
    const headers={...common,'Content-Type':type,'Cache-Control':path==='/'?'no-store':'public,max-age=0,must-revalidate','ETag':tag,'Vary':'Accept-Encoding'}
    const socketOrigin=(url.protocol==='https:'?'wss://':'ws://')+url.host
    headers['Content-Security-Policy']=common['Content-Security-Policy'].replace("connect-src 'self'", "connect-src 'self' "+socketOrigin)
    if(req.headers.get('If-None-Match')===tag)return new Response(null,{status:304,headers})
    if(!decoded.has(path)) decoded.set(path,Uint8Array.from(atob(data),c=>c.charCodeAt(0)))
    const bytes=decoded.get(path)
    const zip=/\bgzip\b/.test(req.headers.get('Accept-Encoding')||'')
    if(zip)headers['Content-Encoding']='gzip'
    return new Response(req.method==='HEAD'?null:zip?bytes:new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
      {headers,encodeBody:zip?'manual':'automatic'})
  }
}
