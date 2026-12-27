import {build} from 'esbuild'
import fs from 'node:fs'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
fs.mkdirSync('dist',{recursive:true})
const read=path=>fs.readFileSync(path)
const assets={}
function add(path,type,bytes){
 const packed=gzipSync(bytes,{level:9})
 const tag='"'+createHash('sha256').update(bytes).digest('hex').slice(0,20)+'"'
 assets[path]=[type,packed.toString('base64'),tag]
 console.log(path,bytes.length,packed.length)
}
const js=await build({entryPoints:['src/main.js'],write:false,bundle:true,minify:true,format:'iife',target:'es2021',legalComments:'inline'})
add('/game.js','text/javascript; charset=utf-8',js.outputFiles[0].contents)
add('/','text/html; charset=utf-8',read('public/index.html'))
add('/ui.css','text/css; charset=utf-8',Buffer.concat(['ui','landscape','staging','play'].map(name=>read('public/'+name+'.css'))))
add('/icon.svg','image/svg+xml',read('public/icon.svg'))
for(const [name,font,weight] of [['space','space-grotesk',500],['ox','oxanium',700]])
  add('/'+name+'.woff2','font/woff2',read('node_modules/@fontsource/'+font+'/files/'+font+'-latin-'+weight+'-normal.woff2'))
add('/licenses.txt','text/plain; charset=utf-8',['three','@fontsource/oxanium','@fontsource/space-grotesk'].map(mod=>mod+'\n'+read('node_modules/'+mod+'/LICENSE')).join('\n\n'))
await build({entryPoints:['src/worker.js'],bundle:true,minify:true,format:'esm',target:'es2022',define:{__ASSETS__:JSON.stringify(assets)},outfile:'dist/worker.mjs'})
