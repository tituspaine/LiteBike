// Four baked panel finishes replace the strips, vent slats and warning
// labels previously built out of solid boxes on every face of a building.
import * as T from 'three'

export function stationSkin(map,accent,glow){
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=1024
  const g=sheet.getContext('2d')
  const stripe='#'+accent.toString(16).padStart(6,'0'),lamp='#'+glow.toString(16).padStart(6,'0')
  const paper='#e2e3dd',black='#0b111b',rail='#273849',edge='#94a7b5'
  const name=['MERIDIAN','FROST','FORGE'][map]
  function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  function text(x,y,word,size,color=paper){
    g.font='900 '+size+'px sans-serif';g.fillStyle=color;g.fillText(word,x,y)
  }
  function brush(top,bottom,start=0,end=512){
    const grad=g.createLinearGradient(0,start,0,end)
    grad.addColorStop(0,top);grad.addColorStop(1,bottom)
    return grad
  }
  function panel(x,y,w,h,c){
    rect(x-5,y-5,w+10,h+10,'#07102080')
    rect(x-3,y-3,w+6,h+6,black);rect(x,y,w,h,c)
    rect(x,y,w,3,'#ffffff95');rect(x,y+h-7,w,7,'#05122560')
    for(const X of [x+7,x+w-14])for(const Y of [y+10,y+h-17]){
      rect(X,Y,7,7,black);rect(X+1,Y+1,5,3,edge)
    }
  }
  function chevrons(x,y,n){
    rect(x-6,y-2,n*24+8,24,black)
    for(let i=0;i<n;i++){
      g.fillStyle='#ffb044'
      g.beginPath();g.moveTo(x,y);g.lineTo(x+14,y);g.lineTo(x+22,y+20);g.lineTo(x+8,y+20);g.fill()
      x+=24
    }
  }
  function vent(x,y,w,n){
    rect(x-3,y-3,w+6,12*n+6,'#688090');rect(x,y,w,12*n,black)
    for(let i=0;i<n;i++){
      rect(x+1,y+3,w-2,6,rail);rect(x+1,y+3,w-2,1,edge)
      y+=12
    }
  }
  function diode(x,y,len,tint){
    rect(x-5,y-6,len+10,20,black)
    rect(x,y-2,len,12,tint);rect(x+1,y,len-2,5,paper)
    const bloom=g.createLinearGradient(0,y,0,y+53)
    bloom.addColorStop(0,tint+'88');bloom.addColorStop(1,tint+'00')
    rect(x,y+9,len,44,bloom)
  }
  const alloy=brush('#b2bec8','#586c81'),grey=brush('#53677d','#212e42')
  for(let i=0;i<4;i++){
    g.setTransform(1,0,0,1,512*(i%2),512*(i>>1))
    rect(0,0,512,512,rail)
    for(const x of [8,465]){
      panel(x,12,39,488,grey)
      for(let k=0;k<8;k++)rect(x+11,62+k*52,16,33,black)
      rect(x+16,75,6,342,edge)
    }
    if(i===0){
      // Numbered airlock with interlocked sliding doors.
      panel(57,12,398,78,alloy)
      rect(86,21,340,57,rail);text(101,62,name+'    /    A',36);diode(369,38,42,lamp)
      for(let k=0;k<2;k++){
        panel(58+k*201,102,195,347,alloy)
        rect(58+k*201,166,195,139,stripe)
        text(138+k*133,281,k?'1':'0',126)
        vent(83+k*201,326,145,5)
        chevrons(78+k*201,414,6)
      }
      rect(58,458,395,40,black);diode(127,470,258,lamp)
    }else if(i===1){
      // Panoramic windows with a lit service bay behind the glazing.
      panel(58,12,395,75,grey)
      vent(84,28,228,3);text(336,57,'B 02',33)
      rect(51,110,407,188,black)
      for(let j=0;j<4;j++){
        const x=58+j*100
        rect(x,117,95,175,brush('#203346','#061326',117,292))
        rect(x,168,95,74,'#152839')
        rect(x+12,164,71,89,rail);rect(x+19,183,57,60,black)
        rect(x+25,189,41,3,lamp);rect(x+25,202,23,2,edge)
        for(let k=0;k<7;k++)rect(x+24+k*6,225,4,4,k%3?stripe:lamp)
        diode(x+10,135,74,lamp)
        rect(x,117,95,150,brush('#97e1ff55','#388ef200',117,267))
      }
      panel(59,313,392,137,grey)
      for(let j=0;j<4;j++)vent(81+j*90,344,79,6)
      rect(58,465,395,20,stripe)
    }else if(i===2){
      // Intake rotor set in a service hatch.
      panel(58,11,396,387,grey)
      rect(61,150,390,98,stripe)
      g.save();g.translate(256,205)
      for(const [r,c] of [[181,black],[177,edge],[169,rail],[148,black],[143,'#08111c']]){
        g.fillStyle=c;g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.fill()
      }
      for(let k=0;k<18;k++){
        g.rotate(Math.PI/9)
        rect(-4,154,8,9,edge)
        g.fillStyle=brush('#0d1928','#61798b',27,132)
        g.beginPath();g.moveTo(-18,20);g.lineTo(0,131);g.lineTo(32,135);g.lineTo(-8,15);g.fill()
      }
      g.fillStyle=rail;g.beginPath();g.arc(0,0,42,0,Math.PI*2);g.fill()
      text(-25,12,'03',34)
      g.restore()
      panel(58,413,395,86,alloy);chevrons(84,444,7);vent(287,429,141,4)
    }else{
      // Frangible cover has its own markings even in the low detail tier.
      panel(55,11,402,490,stripe)
      for(let k=0;k<10;k++)rect(86+k*35,50,22,409,'#04142536')
      vent(78,62,352,6)
      rect(53,176,406,151,black)
      text(83,237,'BREACH',61)
      chevrons(87,277,14)
      rect(76,377,92,57,rail);text(93,417,'X',35);diode(125,398,30,'#ff8822')
      text(193,424,name,37)
    }
    let seed=850+i
    for(let k=0;k<550;k++){
      seed=Math.imul(1664525,seed)+1013904223|0
      rect(seed&511,(seed>>9)&511,1+(seed>>>29),1,k%2?'#07111c4a':'#e4d6be52')
    }
  }
  const texture=new T.CanvasTexture(sheet)
  texture.flipY=false
  return texture
}
