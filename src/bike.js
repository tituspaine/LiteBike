// Biker Lite • R-07. Dimensions are in arena units. The longitudinal drawing
// coordinates below are [station along Z, height, distance from centerline].
import * as T from 'three';

const PI = Math.PI, TAU = 2 * PI, up = new T.Vector3(0,1,0);
const frames = new Map();
const finish = {
  champagne: ['#ffc858'], gold: ['#f1a442',.62,.248], obsidian:['#1d1827',.61,.22],
  pearl: ['#d6e4fa',.36,.25],
  carbon: ['#171a22', .42,.39], rubber: ['#16161d',.12,.65],
  tread: ['#0b0b10', .12,.85], alloy: ['#7b8592',.74,.25],
  ceramic: ['#404854',.48,.31], steel: ['#2c3037',.83,.27],
  copper: ['#cd6b3d',.78,.25], textile: ['#20212b',.08,.77],
  visor: ['#413e60',.88,.13], glass: ['#121826',.83,.1],
  paint: ['white',.46,.21], neon: ['white'], white: ['#deffff'],
  brake: ['#ff142d'], black: ['#090a0d'], inlay: ['#a6b9cc']
};
const raceColors=Object.fromEntries(Object.entries(finish).map(([name,[base]])=>[name,new T.Color(base)]));
// The showroom uses vertex colors for fixed finishes with the same response
// to light. Recolorable paint and lamps remain independent materials.
const family={copper:'alloy',steel:'alloy',tread:'rubber',textile:'rubber',carbon:'ceramic',
  inlay:'white',black:'white',champagne:'white',brake:'white',visor:'glass'};
function build(detail,config=0,suited=true) {
  const batches = new Map();
  let side = 1, axle = 0;
  function V([z,y,x=0]) { return new T.Vector3(side*x,y,z); }
  // Keep the original vertex indices from each shape. The high resolution
  // showroom groups by finish and axle, racing groups by interchangeable part.
  function batch(name) {
    const type=detail ? family[name]||name : 'race',key=detail ? axle+':'+type : type;
    if(!batches.has(key)) batches.set(key,{type,axle:detail?axle:0,p:[],n:[],c:[],indices:[]});
    return batches.get(key);
  }
  function part(name,g) {
    const dest=batch(name), offset=dest.p.length/3;
    if(!g.attributes.normal)g.computeVertexNormals();
    const p=g.attributes.position.array,n=g.attributes.normal.array;
    for(let i=0;i<p.length;i+=3) {
      dest.p.push(p[i],p[i+1],p[i+2]);
      dest.n.push(n[i],n[i+1],n[i+2]);
    }
    if(g.index) {
      const ids=g.index.array;
      for(let i=0;i<ids.length;i++)dest.indices.push(offset+ids[i]);
    } else {
      for(let i=0;i<p.length/3;i++)dest.indices.push(offset+i);
    }
    paintVertices(dest,name,p.length/3);
  }
  function paintVertices(dest,name,count){
    const col=raceColors[name];
    if(detail){
      if(name!=='neon'&&name!=='paint')for(let i=0;i<count;i++)dest.c.push(col.r,col.g,col.b);
      return;
    }
    const kind=name==='neon'?3:name==='paint'?2:finish[name].length===1?1:0;
    for(let i=0;i<count;i++)dest.c.push(col.r,col.g,col.b,kind+4*axle);
  }
  const normal=new T.Vector3(), edge=new T.Vector3();
  function triangles(name,vs) {
    const dest=batch(name);
    for(let i=0;i<vs.length;i+=3){
      const a=vs[i],b=vs[i+1],c=vs[i+2],index=dest.p.length/3;
      normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
      dest.p.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
      dest.indices.push(index,index+1,index+2);
      for(let j=0;j<3;j++)dest.n.push(normal.x,normal.y,normal.z);
    }
    paintVertices(dest,name,vs.length);
  }
  function band(m,rowA,rowB) {
    const vs=[];
    for(let i=0;i<rowA.length-1;i++) vs.push(rowA[i],rowA[i+1],rowB[i],rowB[i],rowA[i+1],rowB[i+1]);
    triangles(m,vs);
  }
  // Faceted wrap between cross sections [z,lo,hi,halfWidth,optional bevel].
  function shell(m,sections) {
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
    const vs=points.map(V), face=T.ShapeUtils.triangulateShape(points.map(([z,y])=>new T.Vector2(z,y)),[]);
    triangles(m,face.flatMap(tri=>tri.map(i=>vs[i])));
    if(depth) {
      const rim=vs.concat([vs[0]]);
      band(m,rim,rim.map(v=>v.clone().add(new T.Vector3(-side*depth,0,0))));
    }
  }
  function rod(m,a,b,r,t=r,n=detail?10:5) {
    const A=V(a),B=V(b),d=B.clone().sub(A);
    const g=new T.CylinderGeometry(t,r,d.length(),n,1);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.normalize()));
    const c=A.lerp(B,.5);
    part(m,g.translate(c.x,c.y,c.z));
  }
  function bulb(m,a,rx,ry,rz,tilt=0,hi=false) {
    const c=V(a);
    part(m,new T.SphereGeometry(1,...(detail?(hi?[32,20]:[14,10]):[7,5])).scale(rx,ry,rz).rotateX(tilt).translate(c.x,c.y,c.z));
  }
  function ring(m,z,y,x,r,u,n=48,arc=TAU,at=0) {
    part(m,new T.TorusGeometry(r,u,detail?6:3,n,arc).rotateZ(at).rotateY(PI/2).translate(x*side,y,z));
  }
  function lathe(m,z,y,profile,n) {
    const pts=profile.map(([x,r])=>new T.Vector2(r,x));
    part(m,new T.LatheGeometry(pts,n).rotateZ(-PI/2).translate(0,y,z));
  }

  function helmetPanel(m,profile,arc=PI,offset=0) {
    const points=[],indices=[],n=detail?28:10;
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
          const a=(q,r,d)=>[z+Math.sin(q)*r,y+Math.cos(q)*r,w+d];
          for(let i=0;i<4;i++){
            const q=i*PI/2+.03;
            panel('obsidian',[a(q,.532,.031),a(q+.41,.607,.062),a(q+.961,.537,.045),a(q+.68,.466,.011)],.08);
            panel('champagne',[a(q,.541,.044),a(q+.423,.608,.084),a(q+.972,.539,.059),a(q+.389,.531,.068)],.025);
            if(detail)ring('neon',z,y,w+.029,.462,.011,10,1.036,q);
          }
        }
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
    const cy=R+.012, n=detail?56:14, r=R-.125;
    axle=back?2:1;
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
    // Chevron grooves, floating rotor laminations and etched rim ticks.
    for (side of [-1,1]) {
      const polar=(a,rad,x)=>[z+Math.sin(a)*rad,cy+Math.cos(a)*rad,x];
      const at=(a,rad,x)=>V(polar(a,rad,x));
      for(let j=0;j<36;j++) {
        const a=j*TAU/36;
        const arc=(t)=>prof.slice(0,5).map(([x,rr],i)=>at(a+.032*i+t,rr+.0015,x));
        band('tread',arc(0),arc(.023));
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
    // Hollow swingarms leave the wheel center open.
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
    if(detail) {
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
      for(const [z,y,x] of [[-.658,.385,.432],[-.788,.924,.464],[-.305,1.075,.46],[.824,1.121,.362],[1.305,1.323,.285]]) {
        rod('alloy',[z,y,x-.023],[z,y,x+.008],.014,.014,6);
        rod('black',[z,y,x+.009],[z,y,x+.011],.007,.007,6);
      }
      rod('brake',[1.56,1.394,.126],[1.46,1.371,.263],.012);
    }
  }
  if(detail)for(const b of batches.values())b.parkedCount=b.indices.length;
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
  if(!detail){
    helmetPanel('neon',[[1.635,.256,.32,.222],[1.662,.259,.315,.228]],.94,PI);
    rod('neon',[.008,1.677],[.451,1.408],.026);
    for(side of [-1,1]){
      rod('paint',[-.083,1.569,.29],[.074,1.404,.449],.041);
      rod('brake',[1.592,1.425,.013],[1.582,1.465,.227],.043,.035);
      rod('steel',[.908,1.028,.296],[1.505,1.276,.322],.077,.113,6);
      rod('neon',[1.505,1.277,.322],[1.556,1.305,.323],.089,.073,6);
      rod('white',[1.546,1.302,.323],[1.566,1.315,.323],.042,.035,5);
    }
  }
  if (detail) {
    helmetPanel('black',[[1.56,.248,.317,.208,.036],[1.579,.251,.319,.212,.031]],1.72);
    helmetPanel('glass',[[1.734,.251,.268,.225,-.014],[1.764,.231,.245,.212,-.014]],2.06);
    helmetPanel('paint',[[1.74,.252,.269,.227,-.013],[1.777,.222,.217,.207],[1.845,.147,.131,.155],[1.871,.074,.054,.081],[1.875,.001,.001,.001]],.21);
    helmetPanel('neon',[[1.635,.256,.32,.222],[1.662,.259,.315,.228]],.92,PI);
    bulb('carbon',[.319,1.2],.278,.177,.295,.48);
    for(let j=0;j<6;j++){
      let z=.003+j*.073,y=1.684-j*.045;
      bulb('carbon',[z,y],.157,.047,.079,.47);
      bulb('neon',[z,y+.038],.041,.012,.039,.47);
    }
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
      // Radius rods, brake lever and finger protection.
      rod('copper',[-.781,1.312,.246],[-.693,1.241,.445],.024);
      rod('alloy',[-.731,1.26,.38],[-.691,1.246,.437],.037);
      rod('steel',[-.693,1.241,.445],[-.602,1.185,.501],.036);
      rod('alloy',[-.644,1.202,.39],[-.699,1.149,.403],.019);
      rod('alloy',[-.699,1.149,.403],[-.677,1.135,.544],.011);
      rod('alloy',[-.677,1.135,.544],[-.647,1.121,.553],.011);
      rod('alloy',[-.69,1.121,.233],[-.596,1.183,.536],.033);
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
  }
  }
  // Additional close-up geometry lives at the end of the same index buffers.
  // Draw ranges hide it in races, including on desktops using the hero bike.
  if(detail&&!config){
    for(const b of batches.values()) b.trackCount=b.indices.length;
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

        // Shoulder sipes, molded double chevrons and sidewall stamping.
        // Each tread follows the crowned tire rather than a flat decal.
        for(let j=0;j<36;j++){
          const a=j*TAU/36;
          const edge=(bias,h)=>[[.07,.001],[.38,.007],[.66,.021],[.86,.053],[.967,.089]]
            .map(([x,d],i)=>at(a+.032*i+bias,R-d+h,x*w));
          const first=edge(.024,.005),last=edge(.165,.005);
          band('rubber',first,last);
          band('tread',edge(.015,.0008),first);
          band('tread',last,edge(.172,.0008));
          band('tread',[at(a+.129,R-.001,w*.38),at(a+.178,R-.015,w*.66),at(a+.225,R-.047,w*.86)],
            [at(a+.142,R-.001,w*.38),at(a+.197,R-.015,w*.66),at(a+.246,R-.047,w*.86)]);
          const q=a+.043;
          band(j%6===1?'alloy':'tread',[at(q,R-.103,w*1.006),at(q+.027,R-.103,w*1.006)],
            [at(q+.024,R-.09,w*.986),at(q+.056,R-.09,w*.986)]);
        }
      }
    }
    axle=0;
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
  // Merge all like finishes once. Instances share the immutable vertex buffers.
  return Array.from(batches.values(),({type,axle,p,n,c,indices,trackCount,parkedCount})=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    g.setIndex(indices);
    if(c.length)g.setAttribute(detail?'color':'surface',new T.Float32BufferAttribute(c,detail?3:4));
    if(axle===3)g.translate(0,-.739,.467);
    else if(axle) g.translate(0,axle===2?-.662:-.607,axle===2?-1.34:1.38);
    g.computeBoundingSphere();
    return {g,type,axle,parkedCount:config||axle?indices.length:parkedCount??0,trackCount:trackCount??(detail&&!config?0:indices.length)};
  });
}

// Soft light spill is geometric, so mobile browsers need no bloom pass.
let glowGeometry, softLight;
function addLamps(bike,mats) {
  if(!glowGeometry) {
    const positions=[],colors=[],indices=[];
    for(const [z,y,x,r] of [[-1.38,.607,.264,.449],[1.34,.662,.331,.502]]) {
      for(const s of [-1,1]) {
        let row=0;
        for(const [d,op] of [[-.14,0],[-.063,.09],[-.015,.26],[.013,.36],[.037,.15],[.11,0]]) {
          for(let i=0;i<=56;i++) {
            const a=TAU*i/56,n=positions.length/3;
            positions.push(s*x,y+(r+d)*Math.cos(a),z+(r+d)*Math.sin(a));
            colors.push(1,1,1,op);
            if(i&&row)indices.push(n-58,n-57,n,n,n-1,n-58);
          }
          row++;
        }
      }
    }
    glowGeometry=new T.BufferGeometry();
    glowGeometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    glowGeometry.setAttribute('color',new T.Float32BufferAttribute(colors,4));
    glowGeometry.setIndex(indices);
    const data=new Uint8Array(64*64*4);
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
      let d=Math.min(1,Math.hypot(x-31.5,y-31.5)/32);
      data.set([255,255,255,Math.round(255*Math.pow(1-d,3))],(y*64+x)*4);
    }
    softLight=new T.DataTexture(data,64,64);
    softLight.magFilter=T.LinearFilter;softLight.needsUpdate=true;
  }
  const light={transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending};
  mats.spill=new T.MeshBasicMaterial({...light,side:T.DoubleSide,vertexColors:true});
  mats.spill.forceSinglePass=true;
  bike.add(new T.Mesh(glowGeometry,mats.spill));
  mats.rear=new T.SpriteMaterial({...light,map:softLight,color:0xff242f});
  mats.front=new T.SpriteMaterial({...light,map:softLight,color:0xc8f8ff});
  for (const s of [-1,1]){
    const rear=new T.Sprite(mats.rear);
    rear.position.set(.157*s,1.449,1.632);
    rear.scale.set(.88,.54,1);
    const head=new T.Sprite(mats.front);
    head.position.set(.259*s,1.153,-1.54);
    head.scale.set(.76,.51,1);
    bike.add(rear,head);
  }
}

function raceFrame(id) {
  const key='race'+id;
  if(!frames.has(key))frames.set(key,build(false,id)[0].g);
  return frames.get(key);
}

// One cheap shader covers all paint, emitters and trim. The fourth surface
// component packs the livery and axle. Moving the wheels in the vertex stage
// preserves their animation without a separate mesh per material and axle.
function racingBike(color) {
  const bike=new T.Group(), paint=new T.Color(color), angle=new T.Vector3();
  const sine=new T.Vector3(), cosine=new T.Vector3(1,1,1);
  const material=new T.ShaderMaterial({
    uniforms:{paint:{value:paint},sine:{value:sine},cosine:{value:cosine}},
    side:T.DoubleSide,
    vertexShader:`
      attribute vec4 surface;
      uniform vec3 paint,sine,cosine;
      varying vec3 tint;
      void main() {
        float axle=floor(surface.a*.25);
        float kind=surface.a-axle*4.;
        vec3 p=position,n=normal;
        if(axle>0.){
          vec2 center=axle==1.?vec2(.607,-1.38):axle==2.?vec2(.662,1.34):vec2(.739,-.467);
          int rotor=int(axle)-1;
          float ca=cosine[rotor],sa=sine[rotor];
          mat2 spin=mat2(ca,sa,-sa,ca);
          p.yz=spin*(p.yz-center)+center;
          n.yz=spin*n.yz;
        }
        vec4 v=modelViewMatrix*vec4(p,1.);
        vec3 N=normalMatrix*n;
        vec3 V=normalize(-v.xyz);
        if(dot(N,V)<0.)N=-N;
        float key=max(0.,dot(N,vec3(-.48,.76,.43)));
        float rim=1.-clamp(dot(N,V),0.,1.);
        // Studio strips on both flanks and a narrow sunset reflection.
        vec3 env=reflect(-V,N);
        float strip=pow(max(0.,dot(env,vec3(.65,.706,.28))),24.);
        float edge=pow(max(0.,dot(env,vec3(-.69,.49,.53))),16.);
        float sky=1.-smoothstep(.0,.21,abs(env.y-.32));
        vec3 base=kind>=2.?paint:surface.rgb;
        vec3 lit=base*(.29+key*1.22)+vec3(.09,.132,.27)*rim*rim*rim
          +vec3(.84,.88,1.)*strip+vec3(.78,.45,.32)*edge
          +vec3(.115,.076,.18)*sky*sky;
        tint=kind==1.||kind==3.?base:kind==2.?mix(lit,base,.51):lit;
        gl_Position=projectionMatrix*v;
      }
    `,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }
    `
  });
  const meshes=[new T.Mesh(raceFrame(0),material)], slots=[0,0];
  bike.add(meshes[0]);
  bike.userData.mounted=on=>{
    if(!on&&!frames.has('parked'))frames.set('parked',build(false,0,false)[0].g);
    meshes[0].geometry=on?raceFrame(0):frames.get('parked');
  };
  function swap(slot,id){
    if(slots[slot]===id)return;
    if(slots[slot])bike.remove(meshes[slots[slot]]);
    if(id)bike.add(meshes[id]||=(new T.Mesh(raceFrame(id),material)));
    slots[slot]=id;
  }
  bike.userData.configure=(model=0,kit=0)=>{
    swap(0,model===4?7:model&3);
    swap(1,kit&3?(kit&3)+3:0);
  };
  bike.userData.tint=cssColor=>paint.set(cssColor);
  bike.userData.update=(dt=0,speed=0)=>{
    angle.x=(angle.x-dt*speed/.595)%TAU;
    angle.y=(angle.y-dt*speed/.65)%TAU;
    angle.z=(angle.z-dt*(1.77+speed*.089))%TAU;
    sine.set(Math.sin(angle.x),Math.sin(angle.y),Math.sin(angle.z));
    cosine.set(Math.cos(angle.x),Math.cos(angle.y),Math.cos(angle.z));
  };
  return bike;
}

let warming=false;
function warmFrames(){
  if(warming||typeof window==='undefined')return;
  warming=true;
  let next=0;
  function step(){
    if(next>=8)return;
    raceFrame(next++);
    schedule();
  }
  function schedule(){
    if(window.requestIdleCallback)window.requestIdleCallback(step,{timeout:650});
    else setTimeout(step,95);
  }
  schedule();
}

export function makeBike(color='#c2ff36',detail=true,suited=true) {
  if(!detail)return racingBike(color);
  warmFrames();
  if(!frames.has(true))frames.set(true,build(true));
  const bike=new T.Group(),wheels=[],mats={},ranges=[];
  let racer, racing=false, chassis=0, upgrade=0,showroom=true;
  function makePart({g,type,axle,trackCount,parkedCount}) {
    if(trackCount<g.index.count||(!suited&&parkedCount<g.index.count)){
      // A separate range per instance. Attribute data stays on the shared GPU buffers.
      const view=new T.BufferGeometry();
      view.index=g.index;
      view.attributes=g.attributes;
      view.boundingSphere=g.boundingSphere;
      if(!suited)view.setDrawRange(0,parkedCount);
      else ranges.push([view,trackCount]);
      g=view;
    }
    if(!mats[type]) {
      const [base,metalness,roughness]=finish[type];
      const vertexColors=g.hasAttribute('color');
      const props={color:vertexColors?0xffffff:base,side:T.DoubleSide,vertexColors};
      mats[type]=metalness==null?new T.MeshBasicMaterial({...props,toneMapped:false}):
        new T.MeshStandardMaterial({...props,metalness,roughness});
    }
    const item=new T.Mesh(g,mats[type]);
    item.name='R07 '+type;
    if(axle===3){
      item.position.set(0,.739,-.467);
      wheels.push([item,0]);
    }else if(axle){
      item.position.set(0,axle===2?.662:.607,axle===2?1.34:-1.38);
      wheels.push([item,axle===2?.65:.595]);
    }
    item.castShadow=true;item.receiveShadow=false;
    return item;
  }
  for(const data of frames.get(true))if(suited||data.parkedCount)bike.add(makePart(data));
  // Bounded per-instance object pool. All geometry is shared across riders.
  const options=[], active=[0,0];
  function swap(slot,id) {
    if(active[slot]===id)return;
    if(active[slot])bike.remove(...options[active[slot]]);
    if(id) {
      if(!options[id]){
        const key='dock'+id;
        if(!frames.has(key))frames.set(key,build(true,id));
        options[id]=frames.get(key).map(makePart);
      }
      bike.add(...options[id]);
    }
    active[slot]=id;
  }
  bike.userData.configure=(model=0,kit=0)=>{
    chassis=model;upgrade=kit;
    if(racing)return racer.userData.configure(model,kit);
    swap(0,model===4?7:model&3);
    swap(1,kit&3?(kit&3)+3:0);
  };
  if(!suited)bike.userData.canopy=t=>{
    for(const panel of options[3]||[]){
      panel.scale.set(.58+.42*t,.12+.88*t,.27+.73*t);
      panel.position.y=(1-t)*.723;
    }
  };
  addLamps(bike,mats);
  bike.userData.showroom=on=>{
    if(on===showroom)return;
    showroom=on;
    for(const [g,n] of ranges)g.setDrawRange(0,on?Infinity:n);
  };
  bike.userData.race=(active=false)=>{
    if(active===racing)return;
    racing=active;
    if(active){
      racer ||= racingBike(mats.neon.color);
      racer.userData.configure(chassis,upgrade);
      for(const obj of bike.children)obj.visible=false;
      bike.add(racer);
    }else{
      bike.remove(racer);
      for(const obj of bike.children)obj.visible=true;
      bike.userData.configure(chassis,upgrade);
    }
  };
  bike.userData.tint=cssColor=>{
    racer?.userData.tint(cssColor);
    mats.neon.color.set(cssColor);
    if(mats.paint){
      mats.spill.color.set(cssColor);
      mats.paint.color.set(cssColor);
      mats.paint.emissive.copy(mats.paint.color).multiplyScalar(.21);
    }
  };
  bike.userData.tint(color);
  // A single shared pit camera can show several bikes at different instants.
  bike.userData.pitSpin=(distance,t)=>{
    for(const [m,r] of wheels)m.rotation.x=r?-distance/r:-t*1.77;
  };
  bike.userData.update=(dt=0,speed=0)=>{
    if(racing)return racer.userData.update(dt,speed);
    for (const [m,r] of wheels) m.rotation.x=(m.rotation.x-dt*(r?speed/r:1.77+speed*.089))%TAU;
  };
  return bike;
}
