// Biker Lite • R-07. Dimensions are in arena units. The longitudinal drawing
// coordinates below are [station along Z, height, distance from centerline].
import * as T from 'three';

const PI = Math.PI, TAU = 2 * PI, up = new T.Vector3(0,1,0);
const frames = new Map();
// [albedo, optical response in paintFragment]. The high bits of the
// response tag identify the mesh's axle or rider rig. All finishes on a
// chassis share one draw, including moving parts and the livery.
const palette={
  ceramic:['#404854',0], pearl:['#d6e4fa',0],
  neon:['white',1], paint:['white',2], visor:['#413e60',3], glass:['#121826',4],
  rubber:['#16161d',5], tread:['#0b0b10',5], carbon:['#171a22',6], textile:['#20212b',7],
  alloy:['#7b8592',8], steel:['#2c3037',8], copper:['#cd6b3d',8],
  gold:['#f1a442',8], obsidian:['#1d1827',8],
  brake:['#ff142d',9], white:['#deffff',10],
  champagne:['#ffc858',11], black:['#090a0d',11], inlay:['#a6b9cc',11]
}
const finishes=Object.fromEntries(Object.entries(palette).map(([name,[css,kind]])=>[name,{color:new T.Color(css),kind}]))
const circles=new Map();
function circle(n){
  if(!circles.has(n))circles.set(n,Array.from({length:n+1},(_,i)=>[Math.cos(TAU*i/n),Math.sin(TAU*i/n)]));
  return circles.get(n)
}
// A growable scratch stream. Groups of three, four and six scalars cover
// positions, surface records and indexed quads. Each body fits Uint16 indices.
class Stream {
  constructor(Type,count){
    this.data=new Type(count)
    this.length=0
  }
  push(a,b,c,d,e,f){
    const i=this.length,n=arguments.length
    if(i+n>this.data.length){
      const next=new this.data.constructor(this.data.length*2)
      next.set(this.data)
      this.data=next
    }
    const data=this.data
    data[i]=a
    if(n>1)data[i+1]=b
    if(n>2)data[i+2]=c
    if(n>3)data[i+3]=d
    if(n>4)data[i+4]=e
    if(n>5)data[i+5]=f
    this.length+=n
  }
  attribute(size){
    const data=this.length<this.data.length*.84?this.data.slice(0,this.length):this.data.subarray(0,this.length)
    return new T.BufferAttribute(data,size)
  }
}

function build(detail,config=0,suited=true,track=false) {
  const near=detail||track
  // The dimensions follow measured high-water marks for each body. Build
  // in typed arrays to avoid large object arrays and whole-buffer copies.
  const capacity=config?2048:detail?49152:track?10240:4608
  const batch={
    p:new Stream(Float32Array,3*capacity),
    n:new Stream(Float32Array,3*capacity),
    c:new Stream(Uint8Array,4*capacity),
    indices:new Stream(Uint16Array,4*capacity)
  };
  let side=1,axle=0;
  function V([z,y,x=0]){return new T.Vector3(side*x,y,z)}
  function part(name,g) {
    const dest=batch,offset=dest.p.length/3;
    if(!g.attributes.normal)g.computeVertexNormals();
    const p=g.attributes.position.array,n=g.attributes.normal.array;
    for(let i=0;i<p.length;i+=3){
      dest.p.push(p[i],p[i+1],p[i+2]);
      dest.n.push(n[i],n[i+1],n[i+2]);
    }
    const ids=g.index?.array;
    if(ids)for(let i=0;i<ids.length;i++)dest.indices.push(offset+ids[i]);
    else for(let i=0;i<p.length/3;i++)dest.indices.push(offset+i);
    paintVertices(name,p.length/3);
  }
  function paintVertices(name,count){
    const {color:col,kind}=finishes[name],tag=kind+16*axle;
    // 8-bit sRGB plus an exact integer rig/finish tag. Decode in the
    // vertex shader. Keeping the dark albedos intact matters on the tires.
    const c=col.getHex(),r=c>>16,g=(c>>8)&255,b=c&255
    for(let i=0;i<count;i++)batch.c.push(r,g,b,tag);
  }
  const normal=new T.Vector3(), edge=new T.Vector3();
  function triangles(name,vs) {
    const dest=batch;
    for(let i=0;i<vs.length;i+=3){
      const a=vs[i],b=vs[i+1],c=vs[i+2],index=dest.p.length/3;
      normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
      dest.p.push(a.x,a.y,a.z,b.x,b.y,b.z);dest.p.push(c.x,c.y,c.z);
      dest.indices.push(index,index+1,index+2);
      for(let j=0;j<3;j++)dest.n.push(normal.x,normal.y,normal.z);
    }
    paintVertices(name,vs.length);
  }
  function band(m,rowA,rowB) {
    const vs=[];
    for(let i=0;i<rowA.length-1;i++) vs.push(rowA[i],rowA[i+1],rowB[i],rowB[i],rowA[i+1],rowB[i+1]);
    triangles(m,vs);
  }
  // Swept fairings with a round shoulder, a tight lower chine and a
  // stamped upper lip. The continuous normals carry the studio reflection.
  function shell(m,sections) {
    const rounded=near&&sections.length>=3
    if(rounded){
      const base=batch.p.length/3
      const profile=[[-.62,0], [.62,0],[.90,.075],[1,.27],[1,.60],[.935,.82],[.71,.966],[.30,1],[-.30,1],[-.71,.966],[-.935,.82],[-1,.60],[-1,.27],[-.90,.075]]
      const n=profile.length
      const rows=[]
      for(let i=0;i<sections.length;i++){
        rows.push(sections[i])
        if(detail&&i<sections.length-1){
          const a=sections[Math.max(0,i-1)],b=sections[i],c=sections[i+1],d=sections[Math.min(sections.length-1,i+2)]
          rows.push(b.map((v,j)=>j?Math.max(Math.min(v,c[j]),Math.min(Math.max(v,c[j]),(9*(v+c[j])-a[j]-d[j])/16)):(v+c[j])/2))
        }
      }
      const v=(row,j)=>{
        const [z,l,h,w]=rows[row],[x,t]=profile[(j+n)%n]
        return V([z,l+(h-l)*t,w*x])
      }
      const N=new T.Vector3()
      for(let i=0;i<rows.length;i++)for(let j=0;j<n;j++){
        const a=v(i,j)
        const tangent=v(i,j+1).sub(v(i,j-1)),along=v(Math.min(i+1,rows.length-1),j).sub(v(Math.max(0,i-1),j))
        N.crossVectors(tangent,along).normalize()
        batch.p.push(a.x,a.y,a.z);batch.n.push(N.x,N.y,N.z)
        if(i){
          const p=base+i*n+j,q=base+i*n+(j+1)%n
          batch.indices.push(p-n,q-n,p,q-n,q,p)
        }
      }
      paintVertices(m,n*rows.length)
      for(const i of [0,rows.length-1]){
        const row=Array.from({length:n+1},(_,j)=>v(i,j))
        band(m,row,Array(n+1).fill(row[0].clone().lerp(row[7],.5)))
      }
      return
    }
    let prev;
    for (const [z,l,h,w,b=.25] of sections) {
      const v=(x,t)=>V([z,l+t*(h-l),w*x]), row=[
        v(-.62,0),v(.62,0),v(1,b),v(1,1-b),v(.64,1),v(-.64,1),v(-1,1-b),v(-1,b),v(-.62,0)];
      if (prev) band(m,prev,row);
      else band(m,row,Array(row.length).fill(v(0,.5)));
      prev=row;
    }
    band(m,prev,Array(prev.length).fill(prev[0].clone().lerp(prev[4],.5)));
  }
  function panel(m,points,depth=0) {
    const vs=points.map(V),face=T.ShapeUtils.triangulateShape(points.map(([z,y])=>new T.Vector2(z,y)),[]);
    triangles(m,face.flatMap(tri=>tri.map(i=>vs[i])));
    if(depth) {
      const rim=vs.concat([vs[0]]);
      band(m,rim,rim.map(v=>v.clone().add(new T.Vector3(-side*depth,0,0))));
    }
  }
  // Emit indexed cylinders straight into the finished vertex buffers.
  // Hundreds of fork fittings, brake bolts, pipes and bearings share the
  // same cached unit circles. No intermediate Three geometry or matrix.
  function rod(m,a,b,r,t=r,n=detail?9:5) {
    const A=V(a),B=V(b),axis=B.clone().sub(A).normalize()
    const right=new T.Vector3().crossVectors(Math.abs(axis.y)>.96?new T.Vector3(1,0,0):up,axis).normalize()
    const top=axis.clone().cross(right),q=new T.Vector3()
    const base=batch.p.length/3
    const slope=(r-t)/Math.max(1e-5,A.distanceTo(B)),factor=1/Math.sqrt(1+slope*slope)
    const table=circle(n)
    for(let k=0;k<n;k++){
      const [x,y]=table[k]
      q.copy(right).multiplyScalar(x).addScaledVector(top,y)
      batch.p.push(A.x+r*q.x,A.y+r*q.y,A.z+r*q.z,B.x+t*q.x,B.y+t*q.y,B.z+t*q.z)
      q.addScaledVector(axis,slope).multiplyScalar(factor)
      batch.n.push(q.x,q.y,q.z,q.x,q.y,q.z)
      const i=base+2*k,j=base+2*((k+1)%n)
      batch.indices.push(i,j,i+1,i+1,j,j+1)
    }
    for(let i=0;i<2;i++){
      const start=batch.p.length/3,s=i?1:-1
      for(let k=0;k<n;k++){
        const at=3*(base+i+2*k)
        batch.p.push(batch.p.data[at],batch.p.data[at+1],batch.p.data[at+2])
        batch.n.push(s*axis.x,s*axis.y,s*axis.z)
        if(k>1)batch.indices.push(start,start+k-1,start+k)
      }
    }
    paintVertices(m,n*4)
  }
  function bulb(m,a,rx,ry,rz,tilt=0,hi=false) {
    const c=V(a),n=detail?(hi?28:12):track?9:7,steps=detail?(hi?18:8):track?6:5;
    const base=batch.p.length/3,ca=Math.cos(tilt),sa=Math.sin(tilt)
    const table=circle(n),profile=circle(steps*2)
    for(let j=0;j<=steps;j++){
      const [y,s]=profile[j]
      for(let k=0;k<n;k++){
        const x=s*table[k][0],z=s*table[k][1]
        batch.p.push(c.x+x*rx,c.y+ca*y*ry-sa*z*rz,c.z+sa*y*ry+ca*z*rz);
        normal.set(x/rx,ca*y/ry-sa*z/rz,sa*y/ry+ca*z/rz).normalize()
        batch.n.push(normal.x,normal.y,normal.z)
        const i=base+j*n+k,l=base+j*n+(k+1)%n
        if(j>0&&j<steps)batch.indices.push(i-n,l,i)
        if(j>1)batch.indices.push(i-n,l-n,l)
      }
    }
    paintVertices(m,(steps+1)*n)
  }
  function ring(m,z,y,x,r,u,n=48,arc=TAU,at=0) {
    const base=batch.p.length/3,sw=detail?5:3,h=circle(sw),main=circle(n)
    for(let j=0;j<=n;j++){
      // Torus across the X axis. Azimuth is measured from the crown.
      const a=at+j*arc/n,C=(at===0&&arc===TAU)?main[j][0]:Math.cos(a),S=(at===0&&arc===TAU)?main[j][1]:Math.sin(a)
      for(let k=0;k<sw;k++){
        const [d,w]=h[k],q=r+u*d
        batch.p.push(side*(x+u*w),y+C*q,z+S*q)
        batch.n.push(side*w,C*d,S*d)
        if(j){
          const i=base+j*sw+k,l=base+j*sw+(k+1)%sw
          batch.indices.push(i-sw,l-sw,i,i,l-sw,l)
        }
      }
    }
    paintVertices(m,(n+1)*sw)
  }
  function lathe(m,z,y,profile,n) {
    const start=batch.p.length/3,table=circle(n)
    for(let j=0;j<profile.length;j++){
      const [x,r]=profile[j]
      const [ax,ar]=profile[Math.max(j-1,0)],[bx,br]=profile[Math.min(j+1,profile.length-1)]
      const s=1/Math.max(1e-6,Math.hypot(bx-ax,br-ar))
      for(let i=0;i<n;i++){
        const [a,b]=table[i]
        batch.p.push(x,y+r*a,z+r*b)
        batch.n.push((ar-br)*s,(bx-ax)*a*s,(bx-ax)*b*s)
        if(j){
          const p=start+j*n+i,q=start+j*n+(i+1)%n
          batch.indices.push(p-n,q-n,p,p,q-n,q)
        }
      }
    }
    paintVertices(m,n*profile.length)
  }
  function helmetPanel(m,profile,arc=PI,offset=0) {
    const points=[],indices=[],n=detail?28:track?18:8;
    profile.forEach(([h,w,f,b,tilt=0],j)=>{
      for(let i=0;i<=n;i++){
        const a=arc*(2*i/n-1)+offset,t=Math.cos(a);
        points.push(Math.sin(a)*w,h+tilt*(1-t),-.36-(t>0?f:b)*t);
        if(j&&i){
          const p=j*(n+1)+i;
          indices.push(p-n-2,p-n-1,p,p-n-2,p,p-1);
        }
      }
    });
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setIndex(indices);
    part(m,g);
  }

  if (config) {
    // Each silhouette fits around the same cell, drive units and rider rig.
    // Alternate shells and kits can be swapped independently in the garage.
    const n=detail?40:12;
    if (config===1) {
      // Kestrel — swept split wings and a long white ceramic nose.
      shell('pearl',[[-2.02,.926,.95,.08],[-1.62,1.05,1.26,.28],[-1.31,1.18,1.34,.34],[-.84,1.26,1.36,.403]]);
      shell('glass',[[-1.72,1.19,1.22,.085],[-1.25,1.3,1.42,.18],[-.752,1.34,1.52,.205]]);
      for(side of [-1,1]){
        panel('pearl',[[-2.04,.924,.107],[-1.58,1.251,.321],[-.779,1.354,.425],[-.39,1.28,.461],[-.925,1.048,.575]],.058);
        panel('glass',[[-1.963,.963,.164],[-1.373,1.213,.45],[-.83,1.309,.475],[-1.19,1.154,.502]]);
        panel('neon',[[-1.922,.96,.185],[-1.09,1.151,.55],[-1.261,1.083,.503]],.014);
        panel('white',[[-2.034,.939,.136],[-1.55,1.126,.467],[-1.591,1.054,.441]]);
        panel('pearl',[[-1.21,1.029,.48],[-.435,1.063,.572],[-.033,.865,.545],[-.641,.414,.564],[-.817,.47,.515]],.071);
        panel('carbon',[[-1.072,.961,.554],[-.151,.916,.589],[-.57,.72,.575]],.019);
        panel('paint',[[-.824,.903,.596],[-.297,.89,.607],[-.689,.529,.595]]);
        panel('pearl',[[.493,1.07,.354],[.922,1.387,.361],[1.81,1.85,.706],[1.61,1.536,.676],[1.325,1.269,.52],[.645,.984,.411]],.095);
        panel('glass',[[.712,1.135,.435],[1.77,1.812,.706],[1.427,1.356,.606]]);
        panel('neon',[[.811,1.158,.476],[1.81,1.851,.72],[1.632,1.633,.712]],.015);
        panel('pearl',[[.58,.514,.426],[1.004,.691,.452],[1.953,.901,.56],[1.479,.563,.566],[.82,.434,.42]],.065);
        panel('neon',[[.756,.555,.536],[1.895,.863,.592],[1.425,.634,.589]]);
        if(detail) for(let i=0;i<3;i++){
          const t=i*.099;
          panel('alloy',[[.922+t,1.122+t*.4,.53],[1.373+t,1.403+t*.4,.67],[1.213+t,1.196+t*.4,.582]],.016);
        }
      }
    } else if(config===2) {
      // Bastion — armored outriggers, protected fairings and rear cargo spine.
      shell('ceramic',[[-1.943,.963,1.251,.351],[-1.431,1.16,1.466,.525],[-.87,1.183,1.476,.491]]);
      shell('carbon',[[.725,1.026,1.442,.455],[1.241,1.288,1.587,.556],[1.947,1.28,1.55,.466]]);
      shell('paint',[[1.332,1.559,1.62,.377],[1.876,1.519,1.614,.317]]);
      if(detail){
        shell('glass',[[-1.971,1.038,1.209,.292],[-1.949,1.031,1.228,.318]]);
        shell('carbon',[[-1.947,1.231,1.277,.146],[-1.436,1.426,1.498,.197],[-1.075,1.439,1.515,.157]]);
        shell('neon',[[-1.953,1.269,1.284,.029],[-1.443,1.486,1.505,.044],[-1.073,1.506,1.521,.059]]);
      }
      for(side of [-1,1]){
        if(detail){
          for(let j=0;j<3;j++){
            const y=1.058+.027*j;
            rod('alloy',[-1.975,y,.027],[-1.975,y+.01,.221+j*.022],.006,.009,6);
          }
          rod('steel',[-1.973,1.024,.024],[-1.98,1.152,.019],.016,.02,6);
          rod('neon',[-1.974,1.004,.071],[-1.949,1.013,.258],.009,.012,6);
          panel('alloy',[[-1.878,1.262,.213],[-1.506,1.446,.272],[-1.341,1.468,.388],[-1.706,1.306,.346]],.025);
        }
        for (const [z,y,w] of [[-1.38,.607,.368],[1.34,.662,.41]]) {
          rod('ceramic',[z,y,0],[z,y,w],.282,.271,8);
          rod('black',[z,y,w],[z,y,w+.023],.203,.201,8);
          ring('copper',z,y,w+.017,.224,.021,n);
          ring('neon',z,y,w+.031,.135,.019,n);
          rod('steel',[z,y,w+.029],[z,y,w+.065],.095,.07,6);
          panel('steel',[[z-.613,y+.307,w],[z-.38,y+.647,w+.115],[z+.38,y+.761,w+.153],[z+.601,y+.31,w+.079],[z+.37,y+.25,w+.099],[z+.21,y+.415,w+.136],[z-.29,y+.41,w+.103]],.129);
          panel('paint',[[z-.484,y+.461,w+.123],[z-.311,y+.633,w+.156],[z+.329,y+.677,w+.187],[z+.464,y+.483,w+.154]],.046);
          for(let j=0;j<5;j++) {
            const t=z-.245+j*.112;
            panel('black',[[t,y+.49,w+.193],[t+.065,y+.589,w+.201],[t+.112,y+.589,w+.207],[t+.047,y+.49,w+.198]]);
          }
        }
        panel('ceramic',[[-1.007,.382,.617],[-1.053,1.175,.612],[-.781,1.297,.579],[-.067,.975,.609],[-.061,.469,.626],[-.653,.283,.59]],.218);
        panel('steel',[[-.926,.51,.641],[-.931,1.09,.633],[-.71,1.156,.64],[-.16,.968,.63],[-.175,.558,.64]],.028);
        for(let i=0;i<4;i++) {
          const y=.539+i*.133;
          panel('copper',[[-.898,y,.655],[-.77,y+.063,.671],[-.25,y+.059,.667],[-.287,y,.665]],.013);
          if(detail) rod('alloy',[-.81,y+.02,.666],[-.81,y+.02,.685],.022,.02,6);
        }
        rod('neon',[-.87,.381,.624],[-.181,.48,.642],.027);
        rod('white',[-1.976,1.168,.041],[-1.974,1.187,.33],.036);
        rod('brake',[1.954,1.433,.014],[1.954,1.431,.393],.041);
      }
    } else if(config===3) {
      // Specter — enclosed smoked canopy with a luminous structural arch.
      shell('glass',[[-1.916,1.008,1.051,.19],[-1.416,1.18,1.546,.342],[-.832,1.226,1.89,.399],[-.329,1.27,1.984,.423],[.14,1.32,1.902,.447],[.898,1.11,1.526,.413],[1.79,1.322,1.447,.197]]);
      for(side of [-1,1]){
        const rim=[[-1.951,1.036,.224],[-1.416,1.526,.333],[-.832,1.861,.379],[-.329,1.95,.397],[.14,1.868,.424],[.898,1.494,.402],[1.79,1.445,.247]];
        for(let j=1;j<rim.length;j++)rod('neon',rim[j-1],rim[j],.018);
        panel('glass',[[-1.873,1.044,.244],[-.777,1.592,.594],[.145,1.708,.642],[1.223,1.172,.457],[.124,.534,.68],[-.372,.71,.644]],.057);
        panel('visor',[[-1.591,1.162,.445],[-.778,1.651,.554],[-.219,1.803,.545],[.366,1.684,.664],[.766,1.377,.631],[-.211,1.142,.704]],.023);
        panel('ceramic',[[-1.377,1.244,.546],[-.716,1.6,.604],[.084,1.737,.631],[-.732,1.536,.664]]);
        panel('neon',[[-1.258,1.298,.574],[-.719,1.542,.683],[-.789,1.488,.69]]);
        panel('steel',[[-1.719,.979,.359],[.129,1.345,.599],[1.805,1.379,.391],[.088,.52,.609],[-.692,.157,.507]],.086);
        panel('carbon',[[-1.646,.91,.457],[.329,1.232,.692],[1.465,1.293,.532],[.588,.606,.683],[-.594,.237,.603]],.066);
        panel('paint',[[-1.59,.88,.502],[.251,1.093,.771],[1.181,1.203,.628],[-.462,.46,.711]],.022);
        panel('glass',[[-1.572,.867,.524],[.258,1.029,.788],[.963,1.123,.68],[-.43,.543,.732]],.019);
        panel('neon',[[-.694,.165,.514],[.658,.751,.713],[1.625,1.303,.537],[.319,.665,.736]]);
        panel('ceramic',[[.432,1.305,.248],[1.937,1.677,.319],[1.537,1.328,.333],[.855,1.203,.381]],.085);
        panel('neon',[[1.004,1.425,.365],[1.936,1.673,.339],[1.636,1.507,.37]]);
        ring('neon',-.43,.819,.749,.113,.014,n);
        rod('white',[-1.909,1.035,.074],[-1.759,1.048,.396],.016);
      }
    } else if(config===7) {
      // Apex. The upper aero channel wraps around the pilot, leaving the
      // centerline open above the helmet. Both reactor fans share axle 3.
      shell('obsidian',[[-2.056,.939,.96,.102],[-1.748,1.07,1.22,.252],[-1.331,1.174,1.427,.361],[-.958,1.229,1.535,.385],[-.736,1.283,1.563,.297]]);
      shell('champagne',[[-2.066,.94,.96,.081],[-1.748,1.214,1.227,.104],[-1.331,1.421,1.439,.072],[-.756,1.533,1.567,.029]]);
      shell('obsidian',[[.467,.907,1.19,.283],[.714,1.029,1.385,.407],[1.336,1.243,1.605,.384],[1.781,1.422,1.698,.182]]);
      shell('champagne',[[.719,1.371,1.397,.083],[1.345,1.603,1.624,.071],[1.787,1.695,1.716,.038]]);
      for(side of [-1,1]) {
        // Gold inlaid filaments trace the intake and wing leading edges.
        panel('obsidian',[[-2.063,.921,.167],[-1.728,1.233,.315],[-1.162,1.45,.449],[-.755,1.547,.455],[-.441,1.055,.581],[-1.036,.894,.512]],.072);
        panel('champagne',[[-2.063,.934,.188],[-1.641,1.242,.398],[-.763,1.544,.49],[-1.005,1.37,.519],[-1.57,1.186,.481]],.026);
        panel('neon',[[-2.067,.917,.203],[-1.316,1.098,.523],[-.812,1.227,.571],[-1.162,1.021,.614]],.021);
        panel('gold',[[-1.666,1.011,.44],[-.804,1.122,.619],[-1.131,.938,.607]],.043);
        panel('obsidian',[[-1.235,1.034,.562],[-.694,1.181,.622],[-.217,1.094,.624],[.052,.723,.594],[-.584,.238,.619],[-.911,.486,.571]],.122);
        panel('gold',[[-1.223,1.031,.594],[-.697,1.152,.654],[-.152,1.053,.654],[-.729,1.063,.676]],.022);
        panel('champagne',[[-.942,.544,.608],[-.581,.163,.596],[.411,.282,.56],[-.524,.303,.661]],.076);
        panel('paint',[[-.847,.529,.642],[-.569,.279,.681],[-.084,.488,.672],[-.491,.49,.694]]);
        // These modular emitters stay outboard of the coaxial drives.
        for(const [z,y,w] of [[-1.38,.607,.418],[1.34,.662,.477]]) {
          axle=z>0?2:1
          const a=(q,r,d)=>[z+Math.sin(q)*r,y+Math.cos(q)*r,w+d];
          for(let i=0;i<4;i++){
            const q=i*PI/2+.03;
            const mount=t=>[V(a(q+t,.384,-.236)),V(a(q+t+.05,.414,-.056)),V(a(q+t+.11,.537,.038))]
            band('steel',mount(.163),mount(.39))
            panel('obsidian',[a(q,.532,.031),a(q+.41,.607,.062),a(q+.961,.537,.045),a(q+.68,.466,.011)],.08);
            panel('champagne',[a(q,.541,.044),a(q+.423,.608,.084),a(q+.972,.539,.059),a(q+.389,.531,.068)],.025);
            if(detail)ring('neon',z,y,w+.029,.462,.011,10,1.036,q);
          }
        }
        axle=0
        // Reactor rotor and floating segmented field.
        const z=-.467, y=.739;
        rod('gold',[z,y,.462],[z,y,.681],.367,.34,detail?32:10);
        rod('obsidian',[z,y,.676],[z,y,.743],.318,.297,detail?32:10);
        ring('champagne',z,y,.743,.304,.014,n);
        ring('neon',z,y,.752,.277,.013,n);
        axle=3;
        for(let i=0;i<6;i++){
          const a=i*TAU/6;
          const q=(v,u)=>[z+Math.sin(v)*u,y+Math.cos(v)*u,.769];
          panel('gold',[q(a,.12),q(a+.643,.243),q(a+1.212,.258),q(a+.34,.116)],.024);
          if(detail)ring('neon',z,y,.774,.236,.014,7,.59,a);
        }
        axle=0;
        ring('champagne',z,y,.786,.124,.012,n);
        bulb('neon',[z,y,.779],.066,.106,.106);
        bulb('white',[z,y,.834],.022,.061,.061);
        // Crown blades, tail assembly and two annular turbo outlets.
        panel('champagne',[[-.25,1.737,.226],[.029,1.949,.248],[-.086,1.728,.251],[-.202,1.687,.259]],.043);
        panel('obsidian',[[.509,1.059,.374],[.69,1.446,.426],[1.711,1.917,.571],[1.46,1.437,.555],[.892,1.02,.484]],.087);
        panel('champagne',[[.589,1.219,.461],[.756,1.472,.474],[1.729,1.928,.594],[1.36,1.652,.577]],.017);
        panel('paint',[[.684,1.154,.477],[1.59,1.766,.608],[1.026,1.199,.53]],.014);
        const axis=z=>[z,1.08+.245*(z-.69),.437+(z-.69)*.041];
        for (const [m,a,b,r,u] of [
          ['obsidian',.637,1.317,.134,.173],['gold',1.31,1.4,.18,.183],
          ['obsidian',1.4,1.738,.177,.134],['champagne',1.735,1.794,.155,.168],
          ['black',1.79,1.806,.144,.134],['neon',1.8,1.829,.101,.096],['white',1.824,1.848,.068,.056]
        ])rod(m,axis(a),axis(b),r,u,detail?12:6);
        if(detail)for(let i=0;i<3;i++){
          const q=1.425+.085*i;
          rod('neon',axis(q),axis(q+.029),.177-.01*i,.174-.01*i);
          rod('neon',[-1.366+i*.069,1.189+i*.027,.512+i*.026],[-1.314+i*.069,1.241+i*.027,.513+i*.026],.014);
        }
      }
    } else if(config===4) {
      // Pulse rims — a second, spinning ring of segmented light turbines.
      for(const [z,y,x,r] of [[-1.38,.607,.392,.595],[1.34,.662,.431,.65]]) {
        axle=z>0?2:1;
        for(side of [-1,1]) {
          const arc=(t,u)=>[z+Math.sin(t)*u,y+Math.cos(t)*u,x+.081];
          ring('neon',z,y,x+.075,r*.392,.022,n);
          ring('alloy',z,y,x+.069,r*.642,.032,n);
          for(let j=0;j<8;j++){
            const a=j*TAU/8;
            panel('neon',[arc(a,r*.385),arc(a+.275,r*.626),arc(a+.589,r*.629),arc(a+.129,r*.412)],.02);
            if(detail)ring('white',z,y,x+.02,r*.824,.011,6,.225,a);
          }
        }
      }
    } else if(config===5) {
      // Ion fins — three swept vanes on each flank.
      for(side of [-1,1]) {
        for(let i=0;i<3;i++) {
          const x=.49+i*.024,z=.871-i*.094,y=.603+i*.235;
          const high=.58+i*.215;
          panel('ceramic',[[z-.12,y,.393],[z+.17,y+.354,x],[z+1,y+high,x+.221],[z+.594,y+high-.407,x+.168]],.063);
          panel('neon',[[z+.071,y+.191,x],[z+.996,y+high-.01,x+.233],[z+.645,y+high-.263,x+.208]],.023);
          rod('carbon',[z-.115,y,.358],[z+.321,y+.359,x+.086],.091,.059);
          if(detail)rod('white',[z+.733,y+high-.201,x+.226],[z+.956,y+high-.027,x+.241],.01);
        }
      }
    } else if(config===6) {
      // Twin jets — two ceramic nacelles with nested powered exhausts.
      for(side of [-1,1]) {
        const axis=(z)=>[.55+(z-.55)*.887,.764+(z-.57)*.152,.563+(z-.57)*.052];
        rod('steel',[.486,.768,.36],axis(.928),.128,.166,8);
        for(const [m,z,z2,r,r2] of [
          ['carbon',.613,1.092,.101,.196],['ceramic',1.082,1.644,.214,.197],
          ['paint',1.642,1.757,.198,.225],['steel',1.747,1.916,.226,.184],
          ['neon',1.913,1.965,.187,.194],['black',1.967,1.973,.161,.16],
          ['white',1.972,1.976,.109,.114],['neon',1.975,2.043,.1,.069]
        ])rod(m,axis(z),axis(z2),r,r2,detail?16:7);
        panel('paint',[[.703,.863,.692],[1.368,.965,.829],[1.521,.896,.831],[1.044,.796,.809]],.023);
        if(detail)for(let i=0;i<3;i++){
          const z=1.157+i*.071;
          rod('copper',axis(z),axis(z+.032),.218,.217,16);
        }
      }
    }
  } else {
  // Two rim-drive assemblies. Only the rotating batches move about their axles.
  for (const back of [false,true]) {
    const z=back?1.34:-1.38, R=back?.65:.595, w=back?.305:.233;
    const cy=R+.012, n=detail?36:track?26:12, r=R-.125;
    axle=back?2:1;
    if(track){
      const crown=[[0,R],[.48*w,R-.009],[.81*w,R-.043],[.985*w,R-.11],[w,r-.046]]
      lathe('rubber',z,cy,[...crown.slice(1).reverse().map(([x,q])=>[-x,q]),...crown],n)
      lathe('steel',z,cy,[[-w,r-.047],[-w*.96,r-.103],[w*.96,r-.103],[w,r-.047]],n)
      for(side of [-1,1]){
        const radial=(a,radius,x)=>V([z+Math.sin(a)*radius,cy+Math.cos(a)*radius,x*w])
        ring('neon',z,cy,w,r-.018,.019,n)
        ring('alloy',z,cy,w*.98,r-.081,.012,n)
        for(let i=0;i<7;i++){
          const a=TAU*i/7
          band('alloy',[radial(a,.061,.52),radial(a+.24,r-.087,.92)],[radial(a+.49,.071,.56),radial(a+.46,r-.085,.92)])
          band('paint',[radial(a,.096,.62),radial(a+.24,r-.094,.94)],[radial(a+.16,.10,.66),radial(a+.31,r-.093,.94)])
        }
        rod('steel',[z,cy,0],[z,cy,w*.66],.13,.102,10)
        rod('neon',[z,cy,w*.66],[z,cy,w*.69],.074,.077,8)
        rod('steel',[z,cy,w*.69],[z,cy,w*.73],.058,.06,6)
      }
      continue;
    }
    if (!detail) {
      lathe('rubber',z,cy,[[-w,r-.045],[-w,r+.056],[-w*.55,R],[w*.55,R],[w,r+.056],[w,r-.045],[-w,r-.045]],n);
      for(side of [-1,1]) {
        ring('neon',z,cy,w,r,.031,14);
        for(let k=0;k<4;k++){
          const t=k*PI/2, v=(a,radius)=>V([z+Math.sin(a)*radius,cy+Math.cos(a)*radius,w+.002]);
          band('alloy',[v(t,r+.03),v(t+.28,r+.03)],[v(t,r+.049),v(t+.28,r+.049)]);
        }
      }
      // A bright moving herringbone on the rear tyre reads in chase view.
      if(back) for(let j=0;j<n;j++){
        const a=j*TAU/n;
        const groove=(t,x)=>new T.Vector3(x*w,cy+(R+.003)*Math.cos(t),z+(R+.003)*Math.sin(t));
        for(const sign of [-1,1]) band(j%4===0?'neon':'tread',
          [groove(a,0),groove(a+.055,sign*.54)],
          [groove(a+.025,0),groove(a+.082,sign*.54)]);
      }
      continue;
    }
    const prof=[[0,R],[w*.38,R-.007],[w*.66,R-.021],[w*.86,R-.053],[w*.97,R-.089],[w,r+.008],[w*.95,r-.015]];
    lathe('rubber',z,cy,[...prof.slice(1).reverse().map(([x,v])=>[-x,v]),...prof],n);
    lathe('steel',z,cy,[[-w,r-.015],[-w*.9,r+.01],[w*.9,r+.01],[w,r-.015],[w,r-.08],[w*.79,r-.108],[-w*.79,r-.108],[-w,r-.08],[-w,r-.015]],n);
    // Floating rotor laminations and etched rim ticks.
    for (side of [-1,1]) {
      const polar=(a,rad,x)=>[z+Math.sin(a)*rad,cy+Math.cos(a)*rad,x];
      const at=(a,rad,x)=>V(polar(a,rad,x));
      for(let j=0;j<36;j++) {
        const a=j*TAU/36;
        if(j%3===0) {
          const pad=(t)=>[at(a+t,r-.03,w*.82),at(a+.12+t,r-.12,w*.92),at(a+.22+t,r-.151,w*.85)];
          band('alloy',pad(0),pad(.065));
          rod('copper',polar(a,r-.055,w*.92),polar(a,r-.055,w*1.02),.019);
          rod('steel',polar(a,r-.055,w*1.02),polar(a,r-.055,w*1.04),.011);
        }
        band(j%4===0?'neon':'ceramic',[at(a,r-.105,w*.96),at(a+.052,r-.105,w*.96)],[at(a,r-.114,w*.96),at(a+.052,r-.114,w*.96)]);
      }
      ring('alloy',z,cy,w*.988,r+.009,.008,n);
      ring('neon',z,cy,w*1.01,r-.011,.014,n);
      ring('black',z,cy,w*.986,r-.032,.009,n);
      ring('ceramic',z,cy,w*.92,r-.095,.018,n);
      ring('neon',z,cy,w*.83,r-.145,.012,n);
      ring('steel',z,cy,w*.79,r-.17,.016,n);
      for(let j=0;j<4;j++) {
        ring('paint',z,cy,w*.982,r+.034,.004,8,.61,j*PI/2+.5);
        ring('inlay',z,cy,w*.981,r+.035,.004,3,.08,j*PI/2+.4);
      }
    }
    lathe('ceramic',z,cy,[[-w*.8,r-.173],[-w*.48,r-.15],[w*.48,r-.15],[w*.8,r-.173],[w*.8,r-.186],[-w*.8,r-.186],[-w*.8,r-.173]],n);
    lathe('neon',z,cy,[[-w*.47,r-.188],[-w*.35,r-.188]],n);
    lathe('steel',z,cy,[[-w*.35,r-.188],[w*.35,r-.188]],n);
    lathe('neon',z,cy,[[w*.35,r-.188],[w*.47,r-.188]],n);
  }
  side=1;axle=0;
  // Monocoque, energy cassette, saddle and tail.
  shell('carbon',[[-1.13,.8,1.16,.2],[-.71,.28,1.17,.3],[.43,.29,1.02,.36],[.81,.53,1.13,.25],[1.43,1.27,1.36,.13]]);
  shell('ceramic',[[-1.55,1.13,1.19,.16],[-1.27,1.09,1.29,.39],[-.83,.91,1.34,.377],[-.26,.78,1.27,.365],[.33,.85,1,.25]]);
  shell('glass',[[-1.48,1.18,1.2,.094],[-1.14,1.27,1.39,.25],[-.794,1.31,1.46,.218],[-.72,1.3,1.32,.18]]);
  shell('steel',[[.43,.83,1.05,.31],[.89,1,1.24,.37],[1.42,1.27,1.42,.26],[1.59,1.38,1.43,.11]]);
  shell('rubber',[[.22,.94,1,.28],[.57,.954,1.032,.295],[.83,1.035,1.16,.257]]);
  if(detail) {
    shell('alloy',[[-1.54,1.145,1.189,.232],[-1.31,1.164,1.235,.395],[-1.01,1.211,1.297,.405],[-.78,1.24,1.3,.37]]);
    shell('paint',[[-1.13,1.378,1.396,.035],[-.794,1.439,1.464,.025]]);
    // Concentric front mudguard stays clear of the rotating tread even at
    // grazing incidence. The racing stripe follows the same crowned surface.
    for(side of [-1,1]){
      const fender=(a,x,r)=>V([-1.38+Math.sin(a)*r,.607+Math.cos(a)*r,x]);
      const edge=a=>{
        const w=.55+.45*Math.cos(a*1.64);
        return [[0,.646],[.11*w,.637],[.198*w,.592],[.216*w,.556],[.201*w,.554]]
          .map(([x,r],i)=>fender(a,x,r+(i>1?(1-w)*.116:0)));
      };
      const stripe=a=>[fender(a,0,.65),fender(a,.041,.648)];
      for(let i=0;i<16;i++){
        const a=-.913+i*.116,b=a+.116;
        band('carbon',edge(a),edge(b));
        band('paint',stripe(a),stripe(b));
      }
      band('steel',edge(-.913),edge(-.913).map(p=>p.clone().add(new T.Vector3(0,-.011,.012))));
    }
    side=1;
    shell('ceramic',[[-.899,.414,.545,.31],[-.628,.22,.546,.367],[.37,.25,.46,.366],[.724,.459,.56,.32]]);
    shell('glass',[[.974,1.19,1.277,.16],[1.5,1.375,1.454,.09],[1.607,1.421,1.443,.033]]);
  }

  for (side of [-1,1]) {
    // Link the fork and swingarm to fixed hub carriers. The rotating rims
    // and brake rotors pass behind the bearing caps.
    if(near){
      panel('steel',[[-1.441,.674,.286],[-1.043,.775,.337],[-1.048,.426,.33],[-1.13,.396,.332],[-1.441,.544,.297]],.042)
      panel('ceramic',[[-1.413,.663,.298],[-1.077,.731,.348],[-1.073,.628,.348],[-1.357,.557,.311]])
      panel('paint',[[-1.352,.653,.329],[-1.101,.704,.358],[-1.211,.653,.348]])
      panel('steel',[[.802,.545,.386],[1.339,.755,.378],[1.433,.707,.38],[1.414,.309,.374],[1.275,.283,.369],[1.305,.546,.388],[.918,.445,.398]],.046)
      panel('ceramic',[[.741,.452,.411],[1.349,.758,.385],[1.397,.611,.388],[1.037,.439,.409]])
      panel('paint',[[.842,.473,.414],[1.211,.663,.397],[1.206,.616,.398]])
      for(const [z,y,x] of [[-1.38,.607,.317],[1.34,.662,.392]]){
        const n=detail?14:8
        rod('steel',[z,y,.137],[z,y,x],.073,.095,n)
        rod('alloy',[z,y,x],[z,y,x+.017],.084,.073,n)
        rod('black',[z,y,x+.017],[z,y,x+.032],.068,.056,n)
        rod('neon',[z,y,x+.032],[z,y,x+.036],.025,.025,6)
        if(detail)ring('copper',z,y,x,.066,.009,20)
      }
    }
    rod('ceramic',[-.867,1.21,.29],[-1.067,.45,.299],.077);
    rod('steel',[.34,.474,.36],[1.132,.323,.369],.085);
    panel('ceramic',[[.344,.638,.356],[1.09,.483,.373],[1.402,.339,.37],[1.433,.235,.368],[1.124,.213,.369],[.41,.374,.353]],.06);
    panel('neon',[[.521,.461,.368],[1.25,.262,.377],[1.401,.271,.38],[1.222,.299,.38]],.005);
    if(detail) {
      rod('copper',[-.881,1.198,.304],[-1.098,.496,.312],.054);
      rod('steel',[-.904,1.151,.303],[-1.004,.819,.306],.087);
      for(let j=0;j<4;j++) rod('alloy',[-.91-j*.024,1.141-j*.082,.304],[-.915-j*.024,1.125-j*.082,.304],.09);
      panel('carbon',[[-1.135,.888,.319],[-.999,.796,.332],[-1.006,.418,.346],[-1.155,.28,.351],[-1.251,.297,.33],[-1.118,.499,.344]],.062);
      panel('paint',[[-1.108,.828,.339],[-1.069,.8,.344],[-1.081,.5,.362],[-1.175,.38,.354],[-1.1,.554,.363]]);
      panel('steel',[[.43,.516,.383],[1.111,.43,.389],[1.318,.339,.39],[1.129,.316,.393]]);
      for(let j=0;j<3;j++)rod('alloy',[.971+j*.089,.365-j*.012,.389],[.977+j*.089,.41-j*.021,.393],.011);
      for(const [z,y,x] of [[-1.107,.423,.345],[1.37,.304,.369],[.445,.472,.396]]) {
        rod('alloy',[z,y,x-.034],[z,y,x+.018],.069,.057);
        rod('black',[z,y,x+.018],[z,y,x+.022],.037);
        rod('copper',[z,y,x+.023],[z,y,x+.026],.024,.022,6);
      }
      rod('steel',[.37,.41,.29],[.802,.86,.291],.071);
      for(let j=0;j<7;j++)rod('copper',[.469+j*.036,.524+j*.036,.292],[.49+j*.036,.545+j*.036,.292],.092);
      for(let j=0;j<5;j++)rod('alloy',[-.64+j*.084,.38,.367],[-.55+j*.084,.71,.371],.014);
      // Twin rear vector ports with heated inners.
      rod('carbon',[.579,.85,.315],[1.476,1.27,.318],.066,.101,8);
      rod('ceramic',[1.095,1.095,.319],[1.516,1.29,.32],.112,.109,8);
      rod('black',[1.514,1.29,.32],[1.533,1.299,.319],.086,.083,8);
      rod('copper',[1.53,1.297,.32],[1.537,1.302,.319],.069,.069,8);
      rod('black',[1.536,1.302,.32],[1.54,1.305,.319],.058,.058,8);
      rod('brake',[1.54,1.305,.32],[1.542,1.306,.319],.037,.037,8);
    }
    // Shaped side armor, energy intake and swept outer fins.
    panel('ceramic',[[-1.545,1.177,.188],[-1.26,1.237,.378],[-.812,1.32,.419],[-.221,1.147,.41],[.205,.977,.395],[-.618,.771,.483],[-.908,.973,.417]],.08);
    panel('paint',[[-1.513,1.151,.224],[-.949,1.156,.461],[-.185,1.131,.45],[-.096,1.119,.446],[-.672,1.063,.507],[-1.023,1.038,.441]],.024);
    panel('carbon',[[-.868,1.044,.43],[-.176,.961,.384],[.286,.688,.405],[.48,.382,.416],[-.64,.247,.34],[-.82,.471,.397]],.038);
    panel('paint',[[-.866,.951,.458],[-.592,1.037,.493],[-.092,.835,.493],[-.37,.602,.488],[-.664,.427,.466],[-.827,.527,.476]],.04);
    panel('neon',[[-.803,.387,.418],[-.64,.23,.382],[.401,.26,.391],[.622,.428,.364],[.335,.304,.41],[-.578,.29,.421]]);
    panel('carbon',[[-.763,.385,.43],[-.554,.309,.42],[.331,.318,.415],[.546,.411,.39],[.32,.386,.419],[-.546,.355,.439]],.08);
    panel('ceramic',[[.602,1.069,.35],[.727,1.231,.35],[1.565,1.499,.195],[1.59,1.395,.21],[.805,.993,.376]],.063);
    panel('paint',[[.698,1.147,.369],[1.558,1.484,.221],[1.533,1.421,.25],[1.085,1.219,.325]],.014);
    rod('brake',[1.579,1.416,.045],[1.573,1.455,.233],.026,.029,6);
    rod('white',[-1.554,1.141,.095],[-1.386,1.131,.334],.021,.026,6);
    if(near) {
      rod('neon',[-1.52,1.106,.172],[-1.158,1.034,.423],.007,.012);
      panel('glass',[[-1.514,1.21,.215],[-1.023,1.302,.371],[-.766,1.315,.393],[-1.234,1.203,.421]],.016);
      panel('neon',[[-1.468,1.204,.264],[-.822,1.28,.427],[-1.224,1.21,.439]]);
      panel('carbon',[[-.746,.98,.485],[-.466,.954,.495],[-.298,.853,.486],[-.505,.83,.503]],.017);
      for (let i=0;i<4;i++){
        const q=i*.046;
        panel('steel',[[-.703+q,.967-q*.16,.502],[-.671+q,.963-q*.16,.502],[-.489+q,.841+q*.07,.512],[-.53+q,.846+q*.07,.512]]);
      }
      panel('ceramic',[[-.602,.39,.441],[-.071,.785,.47],[.239,.606,.446],[.287,.429,.432],[-.178,.37,.455]],.025);
      panel('black',[[-.512,.432,.464],[-.093,.674,.478],[.11,.52,.462],[-.045,.413,.472]]);
      for(let j=0;j<3;j++) {
        const q=j*.07;
        panel('inlay',[[-.349+q,.472,.481],[-.31+q,.472,.481],[-.224+q,.548,.489],[-.263+q,.548,.489]]);
      }
      // Die-cut 07 numeral and staggered chevrons, no texture allocation.
      const stripe=(points,x=.512)=>panel('black',points.map(([a,b])=>[-.62+.072*b+.107*(side>0?1.95-a:a),.655+.13*b,x]));
      stripe([[0,.14],[0,.86],[.15,1],[.8,1],[.93,.86],[.93,.78],[.28,.78],[.28,.22],[.93,.22],[.93,.14],[.78,0],[.14,0]]);
      stripe([[.65,.22],[.65,.78],[.93,.78],[.93,.22]]);
      stripe([[1,1],[1.95,1],[1.95,.79],[1.45,0],[1.1,0],[1.57,.74],[1,.74]]);
      panel('black',[[-.606,.639,.512],[-.409,.639,.512],[-.395,.646,.512],[-.599,.646,.512]]);
      for(let j=0;j<5;j++){
        const q=j*.025;
        panel('black',[[-.753+q,.601,.501],[-.736+q,.601,.501],[-.706+q,.654,.505],[-.725+q,.654,.505]]);
      }
      if(detail)for(const [z,y,x] of [[-.658,.385,.432],[-.788,.924,.464],[-.305,1.075,.46],[.824,1.121,.362],[1.305,1.323,.285]]) {
        rod('alloy',[z,y,x-.023],[z,y,x+.008],.014,.014,6);
        rod('black',[z,y,x+.009],[z,y,x+.011],.007,.007,6);
      }
      rod('brake',[1.56,1.394,.126],[1.46,1.371,.263],.012);
    }
  }
  if(near){
    // Press-formed upper tank and chin spoiler. The service opening below
    // the lamps is low enough to follow the steering fork.
    side=1;
    shell('carbon',[[-1.777,1.078,1.083,.106],[-1.612,1.11,1.194,.248],
      [-1.281,1.205,1.332,.32],[-1.027,1.241,1.391,.309],[-.868,1.28,1.406,.243]])
    shell('glass',[[-1.702,1.133,1.14,.103],[-1.363,1.266,1.331,.19],
      [-1.08,1.315,1.43,.203],[-.818,1.344,1.5,.195],[-.744,1.328,1.457,.162]])
    shell('paint',[[-1.76,1.083,1.091,.057],[-1.581,1.18,1.209,.039],[-1.403,1.277,1.286,.014]])
    // Split rear cowl, vented aero deck and suspended split light bar.
    shell('ceramic',[[.574,1.008,1.144,.302],[.758,1.087,1.267,.327],[1.143,1.229,1.444,.325],[1.552,1.376,1.482,.227],[1.677,1.397,1.453,.159]])
    shell('carbon',[[.768,1.22,1.271,.198],[1.173,1.382,1.465,.235],[1.58,1.44,1.479,.212],[1.665,1.398,1.46,.147]])
    shell('glass',[[1.59,1.363,1.496,.251],[1.687,1.373,1.431,.179]])
    for(side of [-1,1]){
      const a=V([1.633,1.431,.258]),b=V([1.707,1.402,0])
      const rim=(point,t)=>point.clone().add(new T.Vector3(0,t,0))
      band('brake',[a,b],[rim(a,.038),rim(b,.028)])
      band('brake',[rim(a,-.015),rim(b,-.016)],[rim(a,-.026),rim(b,-.025)])
      const top=[[.663,1.21,.301],[.84,1.315,.34],[1.147,1.445,.319],[1.377,1.5,.281],[1.699,1.475,.251]]
      const down=[[.658,1.118,.343],[.84,1.184,.377],[1.147,1.315,.372],[1.377,1.374,.329],[1.641,1.415,.252]]
      const inset=(p,q)=>V(p).lerp(V(q),.41)
      band('paint',top.map(V),top.map((p,i)=>inset(p,down[i])))
      band('carbon',top.map((p,i)=>inset(p,down[i])),down.map(V))
      band('alloy',top.map(V),top.map(([z,y,x])=>V([z,y+.003,x-.044])))
      for(let i=0;i<4;i++){
        const z=.943+.093*i,y=1.362+.032*i
        const l=V([z,y,.023]),r=V([z+.063,y+.019,.191])
        band('steel',[l,r],[l.clone().add(new T.Vector3(0,.021,.031)),r.clone().add(new T.Vector3(0,.011,.023))])
      }
      // Twin headlamp lenses nested under an opaque brow. The thin lower
      // running lights extend outward along the trailing edge of the ducts.
      const A=[-1.719,1.103,.068],B=[-1.612,1.155,.28],C=[-1.321,1.166,.43],D=[-1.661,1.048,.186],E=[-1.462,1.069,.36]
      triangles('glass',[A,B,D,B,D,E,B,E,C].map(V))
      const row=[[-1.73,1.097,.098],[-1.624,1.152,.281],[-1.401,1.163,.414]]
      band('white',row.map(V),row.map(([z,y,x])=>V([z-.008,y-.026,x+.004])))
      band('neon',row.map(([z,y,x])=>V([z-.009,y-.045,x+.009])),row.map(([z,y,x])=>V([z-.007,y-.056,x+.012])))
      if(track){
        rod('copper',[-.876,1.221,.31],[-1.154,.372,.339],.048,.063,7)
        rod('steel',[-.971,.909,.311],[-1.1,.547,.344],.075,.071,7)
        rod('alloy',[-.61,1.188,.342],[-.608,1.188,.536],.034,.043,7)
        rod('neon',[-.61,1.188,.536],[-.608,1.188,.548],.041)
        panel('ceramic',[[-1.3,1.08,.405],[-1.485,1.156,.402],[-.863,1.304,.44],[-.903,1.258,.482]],.027)
        for(let i=0;i<4;i++){
          const j=.074*i
          rod('copper',[.404+j,.453+j,.322],[.445+j,.494+j,.322],.107,.103,7)
        }
        rod('carbon',[.559,.817,.313],[1.413,1.229,.336],.063,.128,8)
      }
      // The exhaust nozzle has a secondary shroud. Bake the tapered lips
      // into the frame instead of drawing oversized cylindrical caps.
      const port=(z)=>[z,1.176+(z-1.251)*.416,.337+(z-1.251)*.059]
      const n=detail?19:10
      rod('carbon',port(1.207),port(1.469),.135,.114,n)
      rod('steel',port(1.463),port(1.596),.116,.105,n)
      rod('alloy',port(1.58),port(1.613),.111,.108,n)
      rod('black',port(1.61),port(1.619),.093,.082,n)
      rod('copper',port(1.618),port(1.621),.071,.068,n)
      rod('neon',port(1.622),port(1.625),.046,.046,n)
      if(detail){
        for(let j=0;j<6;j++){
          const z=1.342+j*.032
          rod(j===4?'copper':'alloy',port(z),port(z+.011),.128-.002*j,.129-.002*j,16)
        }
        for(const k of [0,1,2]){
          const z=-1.651+k*.054
          rod('alloy',[z,1.13+.004*k,.164+.038*k],[z+.003,1.161+.005*k,.167+.038*k],.009)
        }
      }
    }
  }

  axle=4;
  if(suited){
  // Tucked rider. The helmet visor, rear spine and arm plates carry the livery.
  side=1;
  bulb('textile',[.474,1.114],.294,.186,.299,-.11);
  bulb('textile',[.19,1.335],.262,.204,.488,.52);
  bulb('ceramic',[.205,1.409],.264,.163,.394,.55);
  rod('carbon',[.019,1.432],[-.353,1.538],.177,.138);
  // Sweep the visor over a profiled composite shell, keeping a continuous
  // smoked eye slit beneath the overhanging brow and above the chin vent.
  const brow=[1.723,.248,.269,.227,-.014], cheek=[1.573,.248,.316,.208,.032];
  helmetPanel('ceramic',[[1.421,.135,.243,.044,.015],[1.468,.201,.31,.138,.02],cheek,brow,[1.777,.22,.211,.203],[1.841,.143,.123,.15],[1.868,.074,.051,.077],[1.872,.001,.001,.001]]);
  helmetPanel('visor',[[1.574,.25,.319,.211,.031],[1.626,.26,.329,.225,.022],[1.693,.26,.298,.234],[1.724,.249,.272,.229,-.014]],1.72);
  helmetPanel('neon',[[1.722,.255,.28,.234,-.014],[1.738,.254,.271,.23,-.013]],1.95);
  if(!near){
    helmetPanel('neon',[[1.635,.256,.32,.222],[1.662,.259,.315,.228]],.94,PI);
    rod('neon',[.008,1.677],[.451,1.408],.026);
    for(side of [-1,1]){
      axle=4
      rod('paint',[-.083,1.569,.29],[.074,1.404,.449],.041);
      axle=0
      rod('brake',[1.592,1.425,.013],[1.582,1.465,.227],.043,.035);
      rod('steel',[.908,1.028,.296],[1.505,1.276,.322],.077,.113,6);
      rod('neon',[1.505,1.277,.322],[1.556,1.305,.323],.089,.073,6);
      rod('white',[1.546,1.302,.323],[1.566,1.315,.323],.042,.035,5);
    }
  }
  axle=4
  if (detail) {
    helmetPanel('black',[[1.56,.248,.317,.208,.036],[1.579,.251,.319,.212,.031]],1.72);
    helmetPanel('glass',[[1.734,.251,.268,.225,-.014],[1.764,.231,.245,.212,-.014]],2.06);
    helmetPanel('paint',[[1.74,.252,.269,.227,-.013],[1.777,.222,.217,.207],[1.845,.147,.131,.155],[1.871,.074,.054,.081],[1.875,.001,.001,.001]],.21);
    helmetPanel('neon',[[1.635,.256,.32,.222],[1.662,.259,.315,.228]],.92,PI);
    bulb('carbon',[.319,1.2],.278,.177,.295,.48);
  }
  for (side of [-1,1]) {
    rod('textile',[.427,1.124,.181],[.031,.786,.403],.155,.122);
    rod('textile',[.042,.79,.408],[.496,.566,.406],.111,.075);
    bulb('carbon',[.4,.495,.41],.092,.084,.209,.09);
    bulb('ceramic',[.018,.784,.434],.111,.144,.13,-.12);
    rod('textile',[-.069,1.472,.219],[.021,1.166,.46],.121,.084);
    bulb('ceramic',[-.055,1.466,.246],.161,.123,.162,.4);
    rod('carbon',[.015,1.158,.465],[-.559,1.193,.41],.1,.057);
    bulb('carbon',[-.596,1.182,.426],.085,.076,.123,.145);

    panel('neon',[[-.185,1.493,.288],[-.033,1.509,.414],[.068,1.473,.387],[.01,1.471,.405]]);
    if(detail){
      axle=0
      // Radius rods, brake lever and finger protection.
      rod('copper',[-.781,1.312,.246],[-.693,1.241,.445],.024);
      rod('alloy',[-.731,1.26,.38],[-.691,1.246,.437],.037);
      rod('steel',[-.693,1.241,.445],[-.602,1.185,.501],.036);
      rod('alloy',[-.644,1.202,.39],[-.699,1.149,.403],.019);
      rod('alloy',[-.699,1.149,.403],[-.677,1.135,.544],.011);
      rod('alloy',[-.677,1.135,.544],[-.647,1.121,.553],.011);
      rod('alloy',[-.69,1.121,.233],[-.596,1.183,.536],.033);
      axle=4
      for(let j=0;j<3;j++)rod('carbon',[-.63,1.238,.399+.029*j],[-.676,1.202,.395+.035*j],.023);
      rod('alloy',[-.46,1.194,.425],[-.435,1.19,.429],.081);
      rod('black',[-.205,1.17,.444],[-.185,1.17,.449],.095);
      rod('neon',[-.599,1.182,.516],[-.596,1.183,.531],.038);
      bulb('glass',[-.053,1.482,.339],.092,.084,.133,.4);
      panel('ceramic',[[-.151,1.494,.382],[-.029,1.551,.421],[.054,1.501,.38],[.075,1.308,.466],[-.025,1.289,.526],[-.11,1.394,.459]],.072);
      panel('paint',[[-.136,1.49,.404],[-.03,1.51,.444],[.041,1.445,.429],[-.084,1.455,.453]]);
      panel('textile',[[-.086,1.405,.473],[.067,1.398,.441],[.073,1.319,.475],[-.047,1.341,.504]]);
      for(let j=0;j<3;j++)rod('steel',[-.073+.008*j,1.393-.018*j,.484+.009*j],[.056,1.39-.018*j,.46+.009*j],.007);
      panel('ceramic',[[.015,1.587,.249],[.204,1.495,.254],[.392,1.23,.25],[.234,1.247,.292],[.041,1.435,.29]],.06);
      panel('paint',[[.061,1.528,.278],[.237,1.42,.271],[.343,1.289,.274],[.22,1.356,.293]]);
      bulb('carbon',[.027,1.156,.468],.107,.115,.113);
      panel('ceramic',[[-.473,1.256,.44],[-.07,1.261,.527],[.072,1.148,.558],[-.177,1.089,.526],[-.393,1.105,.492]],.07);
      panel('paint',[[-.413,1.222,.482],[-.109,1.233,.545],[.023,1.17,.575],[-.152,1.193,.551]]);
      panel('steel',[[-.093,.814,.478],[.017,.898,.518],[.092,.848,.541],[.057,.687,.529],[-.078,.726,.499]],.032);
      panel('paint',[[-.082,.794,.511],[.012,.865,.539],[.074,.838,.558],[.021,.834,.554]]);
      panel('carbon',[[.038,.882,.479],[.225,1.014,.386],[.496,1.16,.263],[.392,.951,.374],[.098,.756,.51]],.041);
      panel('neon',[[.124,.879,.488],[.421,1.082,.334],[.413,1.053,.344],[.125,.849,.5]]);
      panel('steel',[[.037,.825,.521],[.46,.674,.461],[.523,.521,.472],[.364,.551,.494],[.011,.737,.544]],.049);
      panel('alloy',[[.077,.759,.538],[.403,.643,.477],[.491,.551,.486],[.346,.603,.514]]);
      panel('carbon',[[.176,.5,.446],[.306,.556,.496],[.448,.619,.482],[.557,.502,.486],[.518,.43,.484],[.212,.43,.481]],.045);
      panel('paint',[[.217,.479,.486],[.455,.478,.49],[.52,.503,.499],[.443,.451,.501]]);
      rod('steel',[.382,.418,.409],[.382,.418,.523],.035);
      rod('neon',[.382,.418,.503],[.382,.418,.524],.035);
      panel('carbon',[[-.63,1.585,.143],[-.338,1.564,.233],[-.16,1.676,.192],[-.207,1.533,.208],[-.55,1.433,.171]],.05);
      panel('paint',[[-.557,1.509,.144],[-.339,1.544,.251],[-.169,1.625,.175],[-.292,1.523,.239],[-.49,1.493,.217]],.008);
      rod('steel',[-.286,1.649,.201],[-.286,1.649,.269],.055,.057);
      rod('black',[-.286,1.649,.27],[-.286,1.649,.277],.046,.046);
      rod('neon',[-.286,1.649,.278],[-.286,1.649,.281],.018,.018);
    }
  }
  if(near){
    // Compression-fit spine plates follow the rider's crouched back. Each
    // segment rotates as a unit with the torso as the pilot leans into a bend.
    side=1
    const P=(x,z,h=0)=>new T.Vector3(x,1.696-.602*z-.79*x*x+h,z)
    for(let i=0;i<7;i++){
      const z=.008+i*.068,w=.211-i*.009
      const row=(q,r,h)=>[-1,-.72,-.19,.19,.72,1].map(s=>P(s*r,q+Math.abs(s)*.049,h))
      const a=row(z,w,.002),b=row(z+.019,w+.005,.024),c=row(z+.067,w-.008,.003)
      band('steel',a,b);band('carbon',b,c);band('rubber',c,row(z+.07,w-.014,-.032))
      band(i===6?'brake':'neon',[P(-.036,z+.023,.025),P(.036,z+.023,.025)],[P(-.026,z+.055,.016),P(.026,z+.055,.016)])
    }
    for(side of [-1,1]){
      const shield=[[.004,1.549,.345],[.165,1.477,.286],[.363,1.325,.264],[.491,1.123,.285]]
      const spine=shield.map(([z,h,x])=>V([z,h+.024,x-.052]))
      band('paint',shield.map(V),spine)
      band('steel',spine,shield.map(([z,h,x])=>V([z,h+.052,x-.089])))
      if(track){
        bulb('carbon',[.01,1.166,.47],.107,.123,.116)
        panel('ceramic',[[-.18,1.469,.417],[-.055,1.577,.346],[.074,1.491,.412],[.059,1.303,.493],[-.102,1.394,.46]],.067)
        panel('paint',[[-.141,1.481,.442],[-.048,1.563,.382],[.049,1.49,.444],[-.04,1.493,.442]],.014)
        panel('carbon',[[-.324,1.218,.524],[-.037,1.263,.531],[.084,1.131,.538],[-.193,1.078,.527]],.067)
        panel('paint',[[-.38,1.213,.514],[-.061,1.227,.546],[.064,1.174,.547],[-.068,1.145,.55]])
        rod('neon',[.024,1.143,.538],[.024,1.143,.554],.027)
        rod('alloy',[.005,.768,.512],[.005,.768,.555],.059)
        panel('ceramic',[[.043,.898,.519],[.331,1.149,.39],[.285,1.009,.449],[.093,.857,.528]],.028)
        panel('paint',[[.09,.914,.523],[.329,1.153,.402],[.203,.981,.479]])
        panel('ceramic',[[.078,.814,.521],[.372,.67,.478],[.554,.489,.458],[.406,.477,.484],[.082,.713,.523]],.034)
        panel('paint',[[.058,.776,.531],[.293,.636,.514],[.334,.574,.508],[.105,.722,.534]])
        panel('carbon',[[.323,.606,.509],[.519,.569,.482],[.53,.418,.484],[.212,.446,.496]],.042)
        rod('steel',[-.286,1.649,.211],[-.286,1.649,.28],.067,.051,8)
        rod('neon',[-.286,1.649,.28],[-.286,1.649,.282],.024,.023,6)
      }
    }
    helmetPanel('carbon',[[1.688,.252,.293,.228],[1.742,.248,.27,.252,-.013],[1.771,.231,.225,.216]],1.149,PI)
    helmetPanel('paint',[[1.69,.251,.296,.24],[1.707,.251,.29,.242]],1.03,PI)
    helmetPanel('neon',[[1.632,.255,.325,.233],[1.647,.261,.32,.233]],.72,PI)
  }
  }
  }
  // Only the studio mesh needs close-up spokes, armor and cabling.
  if(detail&&!config&&suited){
    // Twin swept spokes and a turned hub inside the magnetic drive rings.
    // The rear wheel has a larger axle cap and a denser turbine.
    for(const back of [false,true]){
      const z=back?1.34:-1.38,R=back?.65:.595,w=back?.305:.233,y=R+.012;
      const bore=R-.31,hub=back?.125:.102,count=back?7:6;
      axle=back?2:1;
      lathe('steel',z,y,[[-w*.67,.04],[-w*.66,hub*.79],[-w*.53,hub],[-w*.29,hub],
        [w*.29,hub],[w*.53,hub],[w*.66,hub*.79],[w*.67,.04]],32);
      for(side of [-1,1]){
        const polar=(a,rad,x)=>[z+Math.sin(a)*rad,y+Math.cos(a)*rad,x];
        const at=(a,r,x)=>V(polar(a,r,x));
        for(let j=0;j<count;j++){
          const a=j*TAU/count;
          const root=polar(a,hub*.84,w*.52),ankle=polar(a+.17,bore*.58,w*.44);
          const outer=polar(a+.4,bore+.013,w*.69),tip=polar(a+.63,bore+.013,w*.67);
          const split=polar(a+.19,bore*.7,w*.52),inner=polar(a+.087,bore+.013,w*.69);
          panel('steel',[root,ankle,outer,tip,split,polar(a-.24,hub*.92,w*.51)],.028);
          panel('steel',[root,inner,polar(a-.062,bore+.01,w*.65),polar(a-.24,hub*.92,w*.51)],.025);
          panel('alloy',[ankle,outer,polar(a+.46,bore+.011,w*.7),polar(a+.156,bore*.62,w*.464)],.008);
          panel('alloy',[root,inner,polar(a+.016,bore,w*.692),polar(a-.086,hub*.85,w*.536)],.009);
          rod('copper',polar(a,hub*.84,w*.54),polar(a,hub*.84,w*.62),.011,.009,6);
        }
        ring('alloy',z,y,w*.64,hub*.75,.009,32);
        ring('neon',z,y,w*.672,hub*.601,.006,32);
        rod('black',[z,y,w*.58],[z,y,w*.7],hub*.53,hub*.49,16);
        rod('alloy',[z,y,w*.7],[z,y,w*.73],hub*.4,hub*.36,6);
        rod('steel',[z,y,w*.73],[z,y,w*.74],hub*.23,hub*.21,6);

        // Sidewall stamps. The shader handles the crowned tread grooves.
        for(let j=0;j<36;j++){
          const q=j*TAU/36+.043;
          band(j%6===1?'alloy':'tread',[at(q,R-.103,w*1.006),at(q+.027,R-.103,w*1.006)],
            [at(q+.024,R-.09,w*.986),at(q+.056,R-.09,w*.986)]);
        }
      }
    }
    axle=4;
    side=1;
    // Turn a fitted leather or hard-shell section between two body joints.
    // Profiles are normalized along each limb; the padding has its own radius.
    function cuff(m,a,b,sections,n=14){
      const start=V(a),d=V(b).sub(start),len=d.length();
      const g=new T.LatheGeometry(sections.map(([t,r])=>new T.Vector2(r,t*len)),n);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.normalize()));
      part(m,g.translate(start.x,start.y,start.z));
    }
    function pipe(m,points,r,n=8){
      part(m,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(V)),n,r,5,false));
    }
    // Neck roll and nested collar bridge the chin guard and shoulder yoke.
    bulb('textile',[-.116,1.456],.237,.151,.25,.48);
    cuff('carbon',[-.039,1.45],[-.228,1.571],[[0,.143],[.19,.193],[.46,.188],[.51,.165],[.78,.16],[1,.124]]);
    cuff('steel',[-.039,1.45],[-.228,1.571],[[.38,.19],[.42,.195],[.49,.179]]);
    bulb('textile',[.265,1.253],.281,.204,.392,.512);
    // Separate brow gasket, mouth intake and two central air inlets.
    helmetPanel('carbon',[[1.416,.147,.251,.06],[1.459,.205,.322,.141,.02],
      [1.497,.221,.318,.163,.025],[1.544,.241,.321,.189,.03]],1.114);
    helmetPanel('black',[[1.451,.204,.326,.14,.019],[1.518,.232,.326,.186,.03]],.489);
    for(let j=0;j<3;j++){
      const h=1.461+j*.019;
      helmetPanel(j===0?'alloy':'ceramic',[[h,.232,.332,.169,.038],[h+.009,.23,.335,.17,.034]],.391);
    }
    helmetPanel('neon',[[1.44,.193,.31,.12],[1.45,.201,.319,.13]],.21);
    for(side of [-1,1]){
      axle=4
      const upper=[-.068,1.47,.238],elbow=[.018,1.157,.461],hand=[-.588,1.185,.429];
      const hip=[.429,1.121,.194],knee=[.018,.778,.409],heel=[.488,.546,.416];
      cuff('textile',upper,elbow,[[0,.125],[.29,.131],[.57,.116],[.82,.106],[1,.1]]);
      cuff('textile',elbow,hand,[[0,.098],[.22,.113],[.56,.092],[.72,.079],[.91,.066],[1,.062]]);
      cuff('textile',hip,knee,[[0,.155],[.22,.168],[.46,.155],[.77,.138],[1,.125]]);
      cuff('textile',knee,heel,[[0,.109],[.32,.13],[.56,.113],[.81,.091],[1,.085]]);
      // Segmented deltoid and elbow plates with leather flex folds.
      bulb('ceramic',[-.058,1.468,.276],.165,.127,.168,.38);
      panel('ceramic',[[-.204,1.49,.368],[-.138,1.573,.389],[-.027,1.594,.365],
        [.072,1.486,.414],[.048,1.408,.453],[-.067,1.39,.486],[-.166,1.457,.445]],.049);
      panel('paint',[[-.195,1.499,.391],[-.128,1.563,.407],[-.025,1.581,.393],
        [.064,1.491,.433],[-.031,1.524,.443]],.012);
      panel('carbon',[[-.144,1.483,.438],[-.018,1.502,.457],[.046,1.48,.453],[.027,1.424,.462],[-.063,1.421,.486]],.023);
      for(let i=0;i<3;i++){
        const z=-.098+i*.034;
        panel('inlay',[[z,1.449,.49],[z+.021,1.482,.477],[z+.036,1.482,.477],[z+.015,1.449,.49]]);
      }
      for(let j=0;j<4;j++){
        const t=.66+j*.068;
        cuff('carbon',upper,elbow,[[t,.109],[t+.029,.116],[t+.053,.105]],10);
      }
      bulb('carbon',[.022,1.165,.471],.113,.122,.131,.07);
      cuff('ceramic',elbow,hand,[[.105,.094],[.16,.121],[.294,.125],[.626,.104],[.66,.083]]);
      cuff('carbon',elbow,hand,[[.63,.1],[.655,.108],[.789,.092],[.814,.067]]);
      cuff('neon',elbow,hand,[[.766,.096],[.784,.094]]);
      cuff('steel',elbow,hand,[[.81,.075],[.842,.085],[.866,.083],[.89,.072]]);
      panel('paint',[[-.398,1.19,.543],[-.244,1.241,.544],[-.064,1.213,.586],[-.043,1.146,.593],[-.184,1.186,.581]],.009);
      panel('ceramic',[[.033,1.268,.529],[.109,1.198,.542],[.11,1.111,.544],
        [.031,1.05,.528],[-.054,1.098,.571],[-.065,1.197,.589]],.046);
      // Knee and boot pivot plates, heel protectors and closure buckles.
      panel('ceramic',[[.038,.922,.498],[.122,1.012,.43],[.349,1.138,.37],[.251,1.008,.445],[.082,.882,.514]],.036);
      panel('paint',[[.055,.919,.518],[.16,1.021,.464],[.355,1.134,.396],[.154,.979,.481]],.011);
      bulb('carbon',[.044,.784,.457],.12,.155,.144,.11);
      panel('ceramic',[[-.096,.825,.541],[-.025,.915,.519],[.069,.894,.541],[.146,.786,.546],
        [.081,.668,.55],[-.048,.664,.541],[-.117,.749,.518]],.04);
      panel('paint',[[-.098,.786,.55],[-.015,.875,.551],[.072,.849,.56],[.109,.786,.562],
        [.019,.817,.588],[-.064,.752,.562]],.01);
      for(const [z,h,x,r] of [[.014,1.153,.589,.052],[.02,.756,.572,.058],[-.286,1.649,.285,.054]]){
        rod('steel',[z,h,x-.047],[z,h,x],r,r*.94,14);
        ring('alloy',z,h,x,r*.861,.004,18);
        rod('black',[z,h,x],[z,h,x+.007],r*.67,r*.58,8);
        rod('neon',[z,h,x+.007],[z,h,x+.008],r*.24,r*.24,8);
      }
      for(let j=0;j<3;j++){
        const t=.357+j*.123;
        cuff(j===1?'steel':'carbon',knee,heel,[[t,.128],[t+.038,.132],[t+.085,.117]],10);
      }
      panel('rubber',[[.176,.474,.49],[.324,.443,.504],[.555,.47,.497],[.563,.403,.498],[.22,.402,.493]],.132);
      for(let j=0;j<4;j++)rod('steel',[.221+j*.069,.415,.494],[.25+j*.069,.433,.506],.008,.009,6);
      // Visor hinge trim and swept temple vents.
      pipe('alloy',[[-.668,1.56,.081],[-.541,1.58,.214],[-.409,1.603,.257],[-.306,1.626,.267]],.006);
      for(let i=0;i<3;i++){
        const z=-.487+i*.044;
        panel('black',[[z,1.513,.235],[z+.02,1.552,.252],[z+.04,1.553,.256],[z+.02,1.512,.243]]);
      }
      helmetPanel('paint',[[1.769,.237,.237,.219],[1.785,.226,.223,.205]],.54,1.312*side);
      axle=0
      // Lines follow the fairing instead of floating over the gas tank.
      pipe('steel',[[-.674,1.18,.427],[-.731,1.083,.453],[-.906,.978,.435],[-1.014,.829,.379],[-1.097,.448,.376]],.012);
      pipe('copper',[[-.672,1.156,.43],[-.73,1.071,.467],[-.903,.968,.444],[-.996,.811,.397],[-1.074,.446,.389]],.007);
      panel('carbon',[[-.322,.648,.512],[-.136,.791,.504],[.005,.775,.482],[-.205,.6,.497]],.035);
      for(let j=0;j<4;j++){
        const z=-.296+j*.039,h=.651+j*.029;
        panel('alloy',[[z,h,.514],[z+.021,h+.022,.517],[z+.102,h-.047,.521],[z+.069,h-.052,.522]],.012);
      }
      pipe('alloy',[[.54,.406,.407],[.8,.363,.409],[1.22,.291,.41],[1.378,.301,.414]],.008);
      for(let j=0;j<4;j++){
        const z=1.17+.057*j,y=1.13+.026*j;
        rod(j===1?'copper':'alloy',[z,y,.321],[z+.023,y+.011,.321],.115,.115,16);
      }
    }

  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',batch.p.attribute(3))
  const normals=new Int16Array(batch.n.length)
  for(let i=0;i<normals.length;i++)normals[i]=Math.round(Math.max(-1,Math.min(1,batch.n.data[i]))*32767)
  g.setAttribute('normal',new T.BufferAttribute(normals,3,true))
  g.setAttribute('surface',batch.c.attribute(4))
  if(batch.p.length/3>65535)throw new Error('Bike geometry exceeds Uint16 indices')
  g.setIndex(batch.indices.attribute(1))
  // Rotation and body roll can exceed the static geometry by a few cm.
  g.boundingSphere=new T.Sphere(new T.Vector3(0,.97,0),2.56)
  return g
}

// The geometry pool is shared by all bikes. Races and pit cameras use the
// most visible parts of the same body with a lower spoke and bolt count.
function geometry(tier,id=0,parked=false){
  const key=tier*16+id+(parked?8:0)
  if(!frames.has(key))frames.set(key,build(tier===2,id,!parked,tier===1))
  return frames.get(key)
}

let warmed=false
function warmFrames(){
  if(warmed||typeof window==='undefined')return
  warmed=true
  const jobs=[()=>geometry(1,0,true),()=>geometry(1),...Array.from({length:8},(_,i)=>()=>geometry(0,i))]
  let head=0
  const next=()=>{
    jobs[head++]()
    if(head<jobs.length)schedule()
  }
  const schedule=()=>window.requestIdleCallback?window.requestIdleCallback(next,{timeout:660}):setTimeout(next,135)
  schedule()
}

// A single non-shadowing batch renders lamps. The radiance falls off at
// grazing angles and the rear lamps spread in the direction of the exhaust.
let lenses
function lights(uniforms){
  if(!lenses){
    const p=[],uv=[],idx=[]
    for(let i=0;i<2;i++)for(const side of [-1,1]){
      const offset=p.length/3
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        p.push(...(i?[.173*side,1.429,1.716]:[.217*side,1.137,-1.709]))
        uv.push(u,v)
      }
      idx.push(offset,offset+1,offset+2,offset,offset+2,offset+3)
    }
    lenses=new T.BufferGeometry()
    lenses.setAttribute('position',new T.Float32BufferAttribute(p,3))
    lenses.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    lenses.setIndex(idx)
    lenses.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),2.43)
  }
  const m=new T.ShaderMaterial({
    uniforms,blending:T.AdditiveBlending,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 q;
      varying vec3 color;
      uniform float boost;
      void main(){
        q=uv;
        vec4 p=modelViewMatrix*vec4(position,1.);
        float back=step(0.,position.z);
        vec3 N=normalMatrix*vec3(0.,0.,sign(position.z));
        float f=max(0.,dot(N,normalize(-p.xyz)));
        color=mix(vec3(.46,.84,1.),vec3(1.,.043,.021)*(.8+boost*.88),back)*(.2+.8*f);
        p.xy+=q*vec2(.47,.31);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 q;
      varying vec3 color;
      void main(){
        float d=dot(q,q);
        float a=max(0.,1.-d);
        float flare=max(0.,1.-25.*abs(q.y));
        gl_FragColor=vec4(color,a*a*(.19+.9*flare*flare+.58/(1.+40.*d)));
      }`
  })
  return new T.Mesh(lenses,m)
}

const paintVertex=/*glsl*/`
  attribute vec4 surface;
  uniform vec3 paint,sine,cosine;
  uniform float lean,boost,suspension,transfer,breath;
  varying vec3 albedo,local,N,V;
  varying float kind,tail;
  void main(){
    float group=floor(surface.a/16.);
    kind=surface.a-group*16.;
    vec3 p=position,n=normal;
    local=p;
    if(group==4.){
      // Rider weight shifts into the bend while the head stays upright.
      float upper=smoothstep(1.24,1.63,p.y);
      float head=step(1.47,p.y)*step(p.z,-.11);
      p.x-=lean*(.204*upper+.067*head);
      p.y-=(boost*.057+.045*abs(lean)-breath*.012)*upper;
      p.z-=(.093*boost+breath*.009)*upper;
      // The rider looks into the bend. Turn the helmet about its own
      // vertical axis so the chin stays close to the tank.
      float glance=lean*head*.42;
      mat2 look=mat2(1.,-glance,glance,1.)*inversesqrt(1.+glance*glance);
      p.xz=look*(p.xz-vec2(-lean*.27,-.35))+vec2(-lean*.27,-.35);
      n.xz=look*n.xz;
      float pitch=.57*lean*head;
      p.x+=pitch*(p.y-1.61);
      n.xy=mat2(1.,-pitch,pitch,1.)*n.xy;
      p.y+=suspension-transfer*p.z;
    }else if(group>0.){
      vec2 center=group==1.?vec2(.607,-1.38):group==2.?vec2(.662,1.34):vec2(.739,-.467);
      int rotor=int(group)-1;
      float ca=cosine[rotor],sa=sine[rotor];
      mat2 spin=mat2(ca,sa,-sa,ca);
      p.yz=spin*(p.yz-center)+center;
      n.yz=spin*n.yz;
    }else{
      p.y+=(suspension-transfer*p.z)*smoothstep(.28,1.,position.y);
    }
    vec2 d=vec2(p.x,p.y-1.414);
    tail=step(1.2,p.z)*max(0.,1.-dot(d,d)*9.);
    vec4 view=modelViewMatrix*vec4(p,1.);
    N=normalMatrix*n;
    V=-view.xyz;
    vec3 s=surface.rgb*(1./255.);
    albedo=kind==1.||kind==2.?paint:max(s*.0774,s*(s*(s*.305306+.682171)+.012523));
    gl_Position=projectionMatrix*view;
  }`

// Material tags are constant per triangle, so the fragment shader can skip
// optical shading on emitters. One mipmapped studio panorama supplies the
// bright overhead softboxes, the warm horizon and the blue floor reflection.
const paintFragment=/*glsl*/`
  varying vec3 albedo,local,N,V;
  varying float kind,tail;
  uniform float boost,banks,finish;
  uniform vec3 trim;
  uniform vec3 paint;
  uniform sampler2D cards,skyMap;
  uniform float outdoors;
  float sq(float v){return v*v;}
  void main(){
    float type=floor(kind+.5);
    vec3 n=normalize(N),v=normalize(V);
    if(dot(n,v)<0.)n=-n;
    float facing=clamp(dot(n,v),0.,1.);
    vec3 al=albedo,lit;
    if(type==1.||type>=9.&&type<=11.){
      lit=al;
      if(type==1.)lit=mix(al,vec3(1.),boost*.44);
      if(type==9.)lit+=vec3(.14,.025,.012)*boost;
    }else{
      bool paintwork=type==2.;
      if(paintwork&&finish>.5){
        float stripe=fract(local.z*1.45+local.y*.93+abs(local.x)*.82);
        if(stripe<.15||stripe>.937)al=mix(al,trim,.84);
        else if(stripe<.206)al*=.12;
      }
      bool visor=type==3.;
      bool glass=visor||type==4.;
      bool tire=type==5.;
      bool carbon=type==6.;
      bool fabric=type==7.;
      bool metal=type==8.;
      float rough=tire?.64:fabric?.56:carbon?.365:glass?.085:paintwork?.18:metal?.24:.29;
      float metalness=metal?.77:glass?.79:paintwork?.32:tire||fabric?.042:.46;
      float ao=.45+.55*smoothstep(.02,.72,local.y);
      float rim=1.-facing;
      float f5=rim*sq(sq(rim));
      vec3 f=mix(vec3(.056),al,metalness);
      vec3 fresnel=f+(1.-f)*f5*(1.-rough);
      vec3 env=reflect(-v,n);
      vec3 world=env*mat3(viewMatrix);
      vec3 sky=vec3(.18,.22,.35)*(.5+.5*world.y);
      #ifndef DISTANT_RIDER
        if(banks>.5){
          vec2 uv=vec2(atan(world.z,world.x)*.15915494+.5,asin(clamp(world.y,-1.,1.))*.31830989+.5);
          sky=textureLod(cards,uv,rough*7.6).rgb;
          // The same baked skyline that surrounds the track appears on
          // curved visors, fairings and polished hubs as the bike banks.
          if(outdoors>.5&&!tire&&!fabric){
            vec2 st=vec2(uv.x-.0852,clamp(world.y*1.91+.03,.002,.995));
            vec3 horizon=textureLod(skyMap,st,rough*6.1).rgb;
            horizon*=horizon;
            float above=smoothstep(-.08,.04,world.y);
            sky=sky*(glass?.47:.66)+horizon*above*(glass?2.4:1.09);
          }
        }
        if(tire&&local.y<1.323&&abs(local.z)>.69){
          // Chevron siping follows the spinning contact patch. Fade below
          // one pixel rather than letting the stripes shimmer at speed.
          vec2 wheel=local.yz-(local.z>0.?vec2(.662,1.34):vec2(.607,-1.38));
          float phase=atan(wheel.y,wheel.x)*5.72958+abs(local.x)*3.24;
          float mask=1.-smoothstep(.12,.46,fwidth(phase));
          float phaseDist=abs(fract(phase)-.5);
          float groove=1.-smoothstep(.06,.135,phaseDist);
          al*=1.-groove*.84*mask;
          sky*=1.-groove*.86*mask;
          // Rolled shoulders and a narrow specular bevel along each sipe.
          float crown=abs(local.x)/(local.z>0.?.305:.233);
          float lip=1.-smoothstep(.014,.051,abs(phaseDist-.136));
          float channel=1.-smoothstep(.024,.046,abs(crown-.69));
          float fleck=fract(phase*.45+crown*5.);
          sky+=vec3(.25,.31,.46)*(lip*.45+.65*smoothstep(.53,.91,crown))*mask;
          sky*=1.-channel*.78;
          al*=1.+(.4*fleck-.1)*mask;
        }
        if(carbon||fabric){
          vec2 uv=vec2(local.z+local.y*.38,local.y+local.x*.83)*(fabric?184.:103.);
          vec2 fw=fwidth(uv);
          float mask=1.-smoothstep(.25,.83,max(fw.x,fw.y));
          float weave=step(.5,fract((floor(uv.x)+floor(uv.y))*.25));
          float edge=mix(fract(uv.x),fract(uv.y),weave);
          al*=1.+mask*(weave-.5)*.37;
          sky*=1.+mask*(weave*.32-.21-.48*smoothstep(.34,.5,abs(edge-.5)));
        }
      #endif
      // Strip specular highlights are evaluated in view space so the
      // polished edges stay readable when a rider turns away from sunset.
      float strip=max(0.,1.-abs(dot(env,vec3(.26,.88,-.40))-.36)*8.);
      float band=max(0.,1.-abs(dot(env,vec3(-.79,.27,-.53))-.11)*15.);
      sky+=(vec3(.49,.84,1.)*strip*strip+vec3(1.,.66,.51)*band*band)*(1.-rough)*.65;
      float key=max(0.,dot(n,vec3(-.49,.809,.33)));
      float edge=max(0.,dot(n,vec3(.64,.38,-.663)));
      float moon=max(0.,dot(n,vec3(.361,.90,.21)));
      vec3 light=vec3(.19,.207,.34)+key*vec3(1.02,1.12,1.32)+moon*.50+vec3(1.,.51,.32)*edge;
      float coat=paintwork?.14:glass?.24:.045;
      float gloss=1.-rough;
      lit=al*light*(1.-metalness*.63)+sky*(fresnel*gloss+coat*gloss);
      lit+=sq(sq(rim))*vec3(.11,.145,.24)+edge*edge*vec3(.11,.046,.025);
      if(visor){
        lit+=mix(vec3(.017,.025,.08),vec3(.02,.31,.52),sq(rim));
        lit+=vec3(.73,.87,1.)*smoothstep(.88,1.,strip);
      }
      if(paintwork){
        // Two-layer clearcoat. View-dependent pearl shift on the chamfers.
        lit+=al*.167+mix(al.brg,vec3(.64,.83,1.),.73)*sq(rim)*.27;
        lit+=vec3(.81,.91,1.)*sq(sq(strip))*.57;
      }
      if(tire)lit*=vec3(.38,.425,.52);
      lit*=ao;
      // Keep a distinct emitter reflection on the tail and top of tire.
      lit+=vec3(.31,.008,.013)*tail*(.62+.38*boost);
      lit=lit*(1.+lit*.19)/(1.+lit*.78);
    }
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }`

export function makeBike(color='#c2ff36',detail=true,suited=true){
  if(detail)warmFrames()
  const bike=new T.Group(),api=bike.userData
  const paint=new T.Color(color),angle=new T.Vector3(),sine=new T.Vector3(),cosine=new T.Vector3(1,1,1)
  const uniforms={paint:{value:paint},sine:{value:sine},cosine:{value:cosine},lean:{value:0},
    boost:{value:0},finish:{value:0},trim:{value:new T.Color(0xffffff)},suspension:{value:0},cards:{value:null},banks:{value:0},
    breath:{value:0},transfer:{value:0},skyMap:{value:null},outdoors:{value:0}}
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,vertexShader:paintVertex,fragmentShader:paintFragment,
    defines:detail?{}:{DISTANT_RIDER:1}
  })
  mat.onBeforeRender=(renderer,scene)=>{
    const env=scene?.environment
    if(env?.mapping===T.EquirectangularReflectionMapping&&uniforms.cards.value!==env){
      uniforms.cards.value=env;uniforms.banks.value=1
    }
  }
  let racing=false,parked=!suited
  const body=new T.Mesh(geometry(detail?2:0,0,parked),mat)
  body.castShadow=detail
  bike.add(body)
  const lamps=detail?lights(uniforms):null
  if(lamps)bike.add(lamps)
  let level=detail?2:0
  const collection=[],slot=[0,0]
  function ensure(){
    const next=detail?(racing?1:2):parked?1:0
    if(next===level&&parked===body.userData.parked)return
    level=next;body.userData.parked=parked
    body.geometry=geometry(level,0,parked)
    body.castShadow=level===2
    for(const id of slot)if(id){
      collection[id].geometry=geometry(level===2?2:0,id)
      collection[id].castShadow=level===2
    }
    if(!detail){
      mat.defines=parked?{}:{DISTANT_RIDER:1}
      mat.needsUpdate=true
    }
  }
  body.userData.parked=parked
  function swap(i,id){
    if(slot[i]===id)return
    if(slot[i])bike.remove(collection[slot[i]])
    if(id){
      if(!collection[id])collection[id]=new T.Mesh(undefined,mat)
      const part=collection[id]
      part.geometry=geometry(level===2?2:0,id)
      part.castShadow=level===2
      part.scale.setScalar(1);part.position.y=0
      bike.add(part)
    }
    slot[i]=id
  }
  api.configure=(model=0,kit=0)=>{
    api.chassis=model;api.kit=kit
    swap(0,model===4?7:model&3)
    swap(1,kit&3?(kit&3)+3:0)
  }
  api.livery=c=>{
    uniforms.finish.value=c?.fairing?1:0
    uniforms.trim.value.set(c?.color||0xffa85a)
  }
  api.tint=cssColor=>{
    paint.set(cssColor)
    api.paintCss=cssColor
  }
  api.mounted=on=>{parked=!on;ensure()}
  api.canopy=t=>{
    const shell=collection[3]
    if(!shell)return
    shell.scale.set(.58+.42*t,.12+.88*t,.27+.73*t)
    shell.position.y=(1-t)*.723
  }
  api.showroom=on=>{
    if(detail)api.race(!on)
  }
  api.race=(active=false)=>{
    if(active===racing)return
    racing=active;ensure()
    uniforms.breath.value=uniforms.transfer.value=0
    if(!active){uniforms.lean.value=uniforms.boost.value=uniforms.suspension.value=0}
  }
  api.sky=texture=>{uniforms.skyMap.value=texture;uniforms.outdoors.value=texture?1:0}
  api.breathe=value=>{uniforms.breath.value=value}
  let fork=0
  api.motion=(road,shock,recoil,reduced)=>{
    fork=reduced?0:road
    uniforms.transfer.value=reduced?0:shock-recoil*.17
  }
  function sync(){
    sine.set(Math.sin(angle.x),Math.sin(angle.y),Math.sin(angle.z))
    cosine.set(Math.cos(angle.x),Math.cos(angle.y),Math.cos(angle.z))
  }
  api.pitSpin=(distance,t)=>{
    angle.set(0,-distance/.65,-t*1.77);sync()
  }
  api.update=(dt=0,speed=0,time=0,lean=0,boost=0)=>{
    angle.x=(angle.x-dt*speed/.595)%TAU
    angle.y=(angle.y-dt*speed/.65)%TAU
    angle.z=(angle.z-dt*(1.77+speed*.089))%TAU
    sync()
    uniforms.lean.value=lean
    uniforms.boost.value=boost
    uniforms.suspension.value=speed?fork+.003*Math.sin(time*40)+.004*Math.sin(time*14)-.021*Math.abs(lean):0
  }
  api.configure();api.tint(color)
  return bike
}
