// Contact shadows, team diamonds, shield halos and all remote muzzle
// flashes share a single small batch, even in a full six-player match.
import * as T from 'three'
import {terrain,heightAt} from './terrain.js'

export function markers(scene){
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 point;
      varying vec3 style;
      void main(){
        point=position.xy;
        style=instanceColor;
        // The contact decal conforms to the deck plane. Other elements
        // face the lens so a distant diamond is always legible.
        vec4 v=viewMatrix*instanceMatrix[3];
        if(style.x<.5){
          v+=viewMatrix*instanceMatrix*vec4(point.x,0.,-point.y,0.);
        }else{
          v.xy+=point*instanceMatrix[0].x;
        }
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying vec2 point;
      varying vec3 style;
      void main(){
        vec2 p=point;
        float d=length(p);
        vec3 team=mix(vec3(1.,.08,.19),vec3(.91,1.,1.),style.y);
        if(style.x<.5){
          vec2 u=p-vec2(-.27,-.31);
          vec2 axis=vec2(.66,.75);
          float core=1.-smoothstep(.02,.56,d);
          float shade=length(vec2(dot(axis,u),dot(vec2(-.75,.66),u)*2.6));
          float penumbra=1.-smoothstep(.29,.93,shade);
          float ring=(1.-smoothstep(.01,.039,abs(d-.388)))*.82;
          float alpha=min(.83,(core*.67+penumbra*.53)*style.z);
          gl_FragColor=vec4(mix(vec3(.023,.037,.073),team,ring),max(alpha,ring));
        }else if(style.x<1.5){
          float metric=mix(abs(p.x)+abs(p.y),d,style.y);
          float marker=1.-smoothstep(.47,.6,metric);
          float halo=1.-smoothstep(.01,.55,abs(metric-.49));
          gl_FragColor=vec4(team+vec3(.45)*(1.-smoothstep(.06,.46,metric)),marker+.4*halo);
        }else{
          float ray=1.-smoothstep(.01,.126,min(abs(p.x),abs(p.y)));
          float glow=1.-smoothstep(.05,1.,d);
          gl_FragColor=vec4(mix(vec3(1.,.24,.04),vec3(1.,1.,.84),glow),
            min(1.,glow*glow*1.63+glow*ray)*style.z);
        }
      }`
  })
  const plane=new T.InstancedMesh(new T.PlaneGeometry(2,2),material,15)
  const matrix=new T.Matrix4(),color=new T.Color()
  plane.visible=false;plane.count=0
  plane.instanceMatrix.setUsage(T.DynamicDrawUsage)
  plane.frustumCulled=false
  scene.add(plane)
  function stamp(x,y,z,size,mode,team,k,ramp){
    if(plane.count>=15)return
    matrix.makeScale(size,size,size).setPosition(x,y,z)
    if(ramp){
      const width=ramp.dir[1]==='x'
      matrix.elements[width?1:9]=size*(ramp.y-ramp.base)/(width?ramp.w:ramp.d)*(ramp.dir[0]==='+'?1:-1)
    }
    plane.setMatrixAt(plane.count,matrix)
    plane.setColorAt(plane.count++,color.setRGB(mode,+!!team,k))
  }
  return {
    clear(){plane.visible=false;plane.count=0},
    add(p,ally,recoil,map){
      const floor=p.floor||0,jump=Math.max(0,(p.y||0)-floor)
      let ramp
      if(floor>.02&&map!=null)for(const b of terrain(map).ramps){
        if(Math.abs(p.x-b.x)<b.w/2&&Math.abs(p.z-b.z)<b.d/2&&Math.abs(floor-heightAt(b,p.x,p.z))<.05){ramp=b;break}
      }
      const eye=p.eye??(1.55+(p.y||0)-(p.slide>0?.77:0))
      stamp(p.x,floor+.017,p.z,1.23,0,ally,1/(1+jump),ramp)
      stamp(p.x,eye+.64,p.z,p.shield>0?.284:.208,1,ally,1)
      if(recoil>.15){
        const a=(p.aim??p.dir)*Math.PI*.5
        stamp(p.x+Math.sin(a),eye-.06+Math.sin(p.pitch||0),p.z-Math.cos(a),.537*recoil,2,ally,recoil)
      }
      plane.visible=plane.instanceMatrix.needsUpdate=plane.instanceColor.needsUpdate=true
    }
  }
}
