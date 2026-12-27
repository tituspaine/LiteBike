import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
const mf=new Miniflare(convertV4MiniflareOptions({
 modules:true,scriptPath:'dist/worker.mjs',compatibilityDate:'2026-12-01',
 durableObjects:{GAME:{className:'Arena',useSQLite:true}},host:'127.0.0.1',port:Number(process.env.PORT||8787)
}))
console.log((await mf.ready).href)
for(const s of ['SIGTERM','SIGINT'])process.on(s,async()=>{await mf.dispose();process.exit()})
