import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Sim } from './sim';

const black = 0x0c0f12, rubber = 0x191c20, paint = 0x303438, rim = 0x4b5052;
const silver = 0x999990, ivory = 0xe3debf, amber = 0xe7ac41;
const tau = Math.PI * 2;

// Bake the screen printing, striped safety rails and dial scales into one sheet.
class Legends {
  canvas = document.createElement('canvas');
  ctx = this.canvas.getContext('2d')!;
  parts: THREE.BufferGeometry[] = [];
  u = 10; v = 10; row = 0;
  constructor() { this.canvas.width = 2048; this.canvas.height = 1024; }
  stamp(x:number,y:number,z:number,w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void) {
    const W = 5*w, H = 5*h;
    if (this.u + W > 2038) { this.u = 10; this.v += this.row + 16; this.row = 0; }
    const c = this.ctx;
    c.save(); c.translate(this.u+W/2,this.v+H/2); c.scale(5,5);
    c.beginPath(); c.rect(-w/2,-h/2,w,h); c.clip();
    c.textAlign='center'; c.textBaseline='middle'; c.fillStyle='#e3dfca';
    draw(c); c.restore();
    const g = new THREE.PlaneGeometry(w,h).translate(x,y,z), uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setXY(i,(this.u+uv.getX(i)*W)/2048,1-(this.v+(1-uv.getY(i))*H)/1024);
    this.parts.push(g); this.u+=W+16; this.row=Math.max(this.row,H);
  }
  label(x:number,y:number,z:number,text:string,size=5) {
    this.stamp(x,y,z,size*text.length*.78+2,size*1.4,c=>{
      c.font=`bold ${size}px Arial,sans-serif`; c.fillText(text,0,.25);
    });
  }
}

export class Dashboard {
  readonly root = new THREE.Group();
  private readonly horizon = new THREE.Group();
  private readonly hands: THREE.Mesh[] = [];
  private readonly warning = new THREE.MeshStandardMaterial({color:0x632e12,emissive:0xff830e});

  constructor() {
    this.root.name='Instrument panel';
    const ink=new Legends();
    const add=(g:THREE.BufferGeometry,m:THREE.Material,group=this.root)=>{
      const mesh=new THREE.Mesh(g,m); mesh.castShadow=mesh.receiveShadow=true; group.add(mesh); return mesh;
    };
    let seed=117;
    const rand=()=> (seed=seed*16807%2147483647)/2147483647;
    const pieces:THREE.BufferGeometry[]=[];
    const part=(geo:THREE.BufferGeometry,color:number)=>{
      const g=geo.index?geo.toNonIndexed():geo;
      g.deleteAttribute('uv');
      const tint=new THREE.Color(color), a=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<a.length;i+=3) tint.toArray(a,i);
      g.setAttribute('color',new THREE.BufferAttribute(a,3)); pieces.push(g);
    };
    // z is always the front surface, not the centre of the stock.
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,col:number,angle=0)=>
      part(new THREE.BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z-d/2),col);
    const disk=(x:number,y:number,z:number,r:number,d:number,col:number,back=r,n=20)=>
      part(new THREE.CylinderGeometry(r,back,d,n).rotateX(Math.PI/2).translate(x,y,z-d/2),col);
    const plate=(x:number,y:number,z:number,w:number,h:number,d:number,col:number,b=1)=>{
      const a=w/2-b,f=h/2-b,k=Math.min(2,b*1.6);
      const shape=new THREE.Shape(); shape.moveTo(-a+k,-f);shape.lineTo(a-k,-f);shape.lineTo(a,-f+k);
      shape.lineTo(a,f-k);shape.lineTo(a-k,f);shape.lineTo(-a+k,f);shape.lineTo(-a,f-k);shape.lineTo(-a,-f+k);shape.closePath();
      part(new THREE.ExtrudeGeometry(shape,{depth:d-2*b,bevelSegments:1,bevelThickness:b,bevelSize:b}).translate(x,y,z-d+b),col);
    };
    const screw=(x:number,y:number,z:number,r=2.2)=>{
      disk(x,y,z+.25,r*1.24,.6,black,r*1.24,12);
      disk(x,y,z+1,r*.78,.8,rand()>.78?silver:0x595b59,r,8);
      box(x,y,z+1.12,r*1.4,r*.32,.2,black,rand()*tau);
    };
    const module=(x:number,y:number,w:number,h:number)=>{
      plate(x,y,-598,w,h,5,black);plate(x,y,-595,w-2,h-2,4,paint);
      for(const i of [-1,1])for(const j of [-1,1])screw(x+i*(w/2-6),y+j*(h/2-6),-595,1.85);
    };
    const knob=(x:number,y:number,z:number,r:number,a:number)=>{
      disk(x,y,z+1,r+2,2,black);disk(x,y,z+3,r,2,rim,r+1);
      disk(x,y,z+9,r*.87,6,0x555852,r);
      for(let i=0;i<16;i++){
        const t=i*tau/16;
        box(x+r*.91*Math.cos(t),y+r*.91*Math.sin(t),z+8.7,1.1,1,5.7,rubber,t);
      }
      disk(x,y,z+9.6,r*.76,1,0x777872,r*.87);
      box(x,y,z+10,r*1.5,r*.43,1,rubber,a);box(x,y,z+10.3,r*1.39,1.15,.35,ivory,a);
    };
    const stripes=(x:number,y:number,z:number,w:number,h:number)=>{
      plate(x,y,z,w,h,5,black,.6);
      ink.stamp(x,y,z+.14,w-1,h-1,c=>{
        c.strokeStyle='#e5ad46';c.lineWidth=3.7;
        for(let j=-h-w;j<h+w;j+=10){c.beginPath();c.moveTo(-w,j+w);c.lineTo(w,j-w);c.stroke();}
      });
    };

    // Tapered bulkhead and a swept, rolled lip. The shoulders turn down before
    // extending out over the standby cluster and the left video controls.
    const edge=[[0,-118],[165,-118],[184,-119],[196,-125],[205,-139],[217,-169],[226,-183],[240,-189],[291,-191],[305,-195],[313,-207],[325,-249]];
    const path=new THREE.CatmullRomCurve3([...edge.slice(1).reverse().map(([x,y])=>new THREE.Vector3(-x,y,-581)),...edge.map(([x,y])=>new THREE.Vector3(x,y,-581))]);
    const outline=path.getPoints(160);
    const hull=new THREE.Shape(outline.map(p=>new THREE.Vector2(p.x,p.y)));
    hull.lineTo(312,-391);hull.lineTo(301,-400);hull.lineTo(-301,-400);hull.lineTo(-312,-391);hull.closePath();
    part(new THREE.ExtrudeGeometry(hull,{depth:61,bevelSegments:2,bevelSize:2,bevelThickness:2}).translate(0,0,-663),0x25292b);
    const profile=[[-6,-665],[5,-665],[6,-585],[5,-577],[3,-574],[-3,-574],[-6,-577],[-7,-584],[-6,-665]];
    const pos:number[]=[],indices:number[]=[];
    outline.forEach((p,i)=>{
      const t=path.getTangent(i/160);
      profile.forEach(([r,z],j)=>{
        const n=pos.length/3,k=n-profile.length;
        pos.push(p.x-t.y*r,p.y+t.x*r,z);
        if(i&&j)indices.push(k-1,k,n,n,k-1+profile.length,k-1);
      });
    });
    const hood=new THREE.BufferGeometry();hood.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));hood.setIndex(indices);hood.computeVertexNormals();part(hood,0x24272a);
    const piping=(y:number,z:number,r:number,col:number)=>{
      const curve=new THREE.CatmullRomCurve3(outline.map(p=>new THREE.Vector3(p.x,p.y+y,z)));
      part(new THREE.TubeGeometry(curve,180,r,8,false),col);
    };
    piping(3,-575,1.55,0x444647);piping(-4,-576,1.65,rubber);
    for(let i=0;i<100;i++){
      const t=rand(),p=path.getPoint(t),v=path.getTangent(t);
      box(p.x,p.y+3+rand()*.6,-573.37,rand()*4+.3,rand()*.45+.12,.32,rand()>.75?silver:0x696961,Math.atan2(v.y,v.x));
    }
    for(const side of [-1,1]){
      for(let j=0;j<9;j++) box(side*(70+j*7),-111.6,-615,3,1.1,33,black);
      for(const y of [-226,-281,-341,-388])screw(side*307,y,-600,2.9);
      for(const x of [26,188,260])screw(side*x,-391,-600,2.6);
    }

    // Rub-through follows the high edges of the instrument castings.
    const wear=(x:number,y:number,z:number,length:number,vertical=false)=>{
      for(let i=0;i<length/7;i++){
        const u=(rand()-.5)*length, v=rand()*.48, w=.4+rand()*2.6;
        box(x+(vertical?v:u),y+(vertical?u:v),z,vertical?.36:w,vertical?w:.36,.22,rand()>.7?0x95948a:0x6b6e6c);
      }
    };
    for(const s of [-1,1]){
      wear(s*100,-183,-588.87,165);wear(s*192,-266,-588.87,155,true);
      wear(s*252,-398,-599.8,89);wear(s*100,-349,-588.87,152);
    }

    // Four stacked rebates leave all glass at -595 clear of the framing.
    const frame=(x:number,y:number,w:number,h:number,b:number,z:number,d:number,col:number)=>{
      for(const side of [-1,1]){
        plate(x,y+side*(h+b)/2,z,w+2*b,b,d,col,Math.min(.9,b*.22));
        plate(x+side*(w+b)/2,y,z,b,h,d,col,Math.min(.9,b*.22));
      }
    };
    for(const x of [-100,100]){
      const y=-266;
      plate(x,y,-596,196,186,6,black,1.5);
      frame(x,y,159,160,3,-593,4,rubber);
      frame(x,y-.5,164,164,10.5,-589,8,0x373c40);
      for(const s of [-1,1]){
        const xx=x+s*88,yy=y+s*87.5+1;
        box(xx+6*s,y,-590,2,161,7,rubber);
        for(let i=0;i<6;i++){
          const offset=(i-2.5)*19;
          for(const horizontal of [true,false]){
            const a=horizontal?x+offset:xx, b=horizontal?yy:y+offset;
            box(a,b,-588.6,11.1,10.7,1,black);
            plate(a,b,-585.7,9.4,9.2,3.1,rand()>.5?0x646869:0x545958,.72);
            box(a,b,-585.55,5.1,5.1,.28,0xc7c5b6);
            if(horizontal)box(a,b-5.85*s,-588.8,.77,3,.4,silver);
            else box(a-5.95*s,b,-588.8,3,.77,.4,silver);
          }
        }
        for(const t of [-1,1]){
          screw(x+s*89,y+t*87,-589,2.7);
          screw(xx,y+t*76,-589,1.85);
          plate(xx,y+t*64,-586,9.2,10,4,rubber,.65);
          ink.label(xx,y+t*64,-585.8,t>0?'BRT':s<0?'FCR':'COM',3.6);
        }
        knob(x+s*71,y+88,-591.5,4.2,s*.55);
        plate(x+s*67,y-87,-586,16,9,4,rubber,.7);
        ink.label(x+s*67,y-87,-585.8,s<0?'TSD':'WPN',4.8);
      }
      module(x,-377,110,23);
      ink.label(x,-373,-594.8,x<0?'MULTI PURPOSE DISPLAY   •   L':'MULTI PURPOSE DISPLAY   •   R',4.7);
      ink.label(x,-380,-594.8,x<0?'P/N  712–046     S/N   0178':'P/N  712–046     S/N   0231',3.7);
    }
    frame(0,-151.7,212,44,2.5,-592,8,black);
    frame(0,-152,217,49,2,-591,7,rim);
    for(const s of [-1,1]){
      plate(116*s,-152,-594,11,48,7,paint);
      for(const t of [-1,1]){
        plate(116*s,-152+t*10,-590,8,14,5,rubber,.7);
        ink.label(116*s,-152+t*10,-589.7,t>0?'▲':'▼',5.8);
      }
    }
    frame(-155,-151.5,57,33,3,-592,8,black);
    for(const s of [-1,1])stripes(-155+s*31,-152,-589.5,5.6,35);
    ink.label(-155,-131.8,-590.8,'PUSH TO RESET',4.3);
    add(new THREE.BoxGeometry(39,1.6,2).translate(-155,-169,-590),this.warning);
    module(157,-151,67,49);
    ink.label(157,-133,-594.8,'FIRE DET / EXTG',5);
    for(let i=0;i<3;i++){
      const x=137+i*20;
      plate(x,-149,-592,14,16,4,black);
      plate(x,-149,-589,10,12,4,0x582822);
      ink.label(x,-164,-594.8,['ENG 1','APU','ENG 2'][i],4.25);
      stripes(x-7,-149,-587,4,17);
    }
    stripes(184,-149,-587,4,17);

    // Ball vent, armament strip, hinged jettison guard and knurled gain pots.
    module(-252,-226,99,52);
    disk(-226,-226,-591,18,5,black,20,36);
    part(new THREE.TorusGeometry(15.5,2.5,8,32).translate(-226,-226,-591),rim);
    disk(-226,-226,-589,13,3,black);
    for(let i=-2;i<=2;i++)box(-226,-226+i*4,-586,2*Math.sqrt(154-i*i*16),1.55,4,rim,.09);
    stripes(-273,-228,-592,31,31);
    plate(-273,-228,-587,24,21,6,rubber);
    ink.label(-273,-231,-586.8,'JETT',6);ink.label(-273,-224,-586.8,'EMER',5);
    box(-273,-216,-585,25,3.5,5,rim);
    module(-252,-273,99,39);
    ink.label(-252,-261,-594.8,'ARMAMENT',5.8);
    for(let i=0;i<3;i++){
      const x=-279+i*27;
      plate(x,-275,-593,17,14,3,black,.6);plate(x,-275,-589,13,11,5,i===0?0x773326:rim,.8);
      ink.label(x,-286,-594.8,['A / S','GND','ORIDE'][i],4.7);
    }
    module(-252,-328,99,68);
    ink.label(-252,-303,-594.8,'VIDEO',6);
    for(const s of [-1,1]){
      knob(-252+s*25,-325,-595,9,s*.76);
      ink.label(-252+s*25,-310,-594.8,s<0?'TADS':'FLIR',5.2);
      ink.label(-252+s*25,-341,-594.8,s<0?'GAIN':'LEVEL',5);
    }
    knob(-252,-341,-595,6,.25);ink.label(-252,-354,-594.8,'SYM',4.5);
    module(-252,-379,99,30);
    for(let i=-7;i<=7;i++)box(-252+i*5,-379,-594.7,2.7,15,1,black,-.25);

    // Standby instruments. Fixed aircraft reticle over a free rolling drum.
    module(264,-243,74,76);
    stripes(213,-237,-593,22,55);plate(213,-237,-586,13,43,8,0x8c3522,1.8);
    box(213,-216,-585,18,5,7,rim);ink.label(213,-270,-599.7,'FIRE',5.4);
    const socket=(x:number,y:number,r:number)=>{
      disk(x,y,-591,r+4,5,black,r+5,48);disk(x,y,-589,r+2,2,rim,r+4,48);
      disk(x,y,-588,r,2,black,r+2,48);
      part(new THREE.TorusGeometry(r+1,1.6,8,48).translate(x,y,-587),rubber);
    };
    socket(264,-243,26);
    this.root.add(this.horizon);this.horizon.position.set(264,-243,-587.8);
    for(const side of [-1,1]){
      add(new THREE.CircleGeometry(25,36,side>0?0:Math.PI,Math.PI),new THREE.MeshStandardMaterial({color:side>0?0x546875:0x654d39}),this.horizon);
      box(264+side*12,-243,-584,11,1.8,1,amber);
      box(264+side*6,-245,-584,2,5,1,amber);
    }
    const line=new THREE.MeshStandardMaterial({color:ivory});
    const bars=[];
    for(let i=-3;i<=3;i++)bars.push(new THREE.BoxGeometry(i===0?48:i%2?8:16,1,.35).translate(0,i*5,.4));
    add(mergeGeometries(bars),line,this.horizon);
    for(let i=-5;i<=5;i++){
      const a=i*Math.PI/12;box(264+Math.sin(a)*24,-243+Math.cos(a)*24,-584,1.25,i%2?3:5,1,ivory,-a);
    }
    disk(264,-243,-583,1.7,2,amber);knob(285,-271,-595,4,.3);
    for(const x of [226,277]){
      const y=-312;
      module(x,y,50,58);socket(x,y,19);
      ink.stamp(x,y,-587.6,38,38,c=>{
        c.font=x===226?'bold 3.9px Arial':'bold 3.3px Arial';
        for(let i=0;i<=40;i++){
          const a=(i/40-.5)*4.8;
          c.save();c.rotate(a);c.fillStyle=i>=36?'#f28159':'#e2e4d9';
          c.fillRect(i%5?-.36:-.7,-18.5,i%5?.72:1.4,i%5?2:3.7);c.restore();
          if(i%(x===226?5:10)===0)c.fillText(String(i*(x===226?2:5)),Math.sin(a)*11.8,-Math.cos(a)*11.8);
        }
        c.font='bold 3.2px Arial';c.fillText(x===226?'M/S':'ALT',0,6);
      });
      const hand=add(new THREE.CylinderGeometry(.42,1.18,18,6).translate(0,6.5,0),line);
      hand.position.set(x,y,-586);this.hands.push(hand);disk(x,y,-584,2.2,2,amber);
    }
    module(252,-367,99,45);
    ink.label(252,-355,-594.7,'STANDBY   •   INSTR',5.4);
    for(let i=-6;i<=6;i++)box(252+i*5,-372,-594.6,2.8,16,1,black,.25);

    add(mergeGeometries(pieces),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.69,metalness:.17}));
    const map=new THREE.CanvasTexture(ink.canvas); map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    add(mergeGeometries(ink.parts),new THREE.MeshStandardMaterial({map,alphaTest:.32,roughness:.82,emissiveMap:map,emissive:0x565656}));
  }

  update(s:Sim,time:number,caution:boolean):void {
    const m=s.me;
    this.horizon.rotation.z=THREE.MathUtils.clamp((m.ax*Math.cos(m.yaw)-m.az*Math.sin(m.yaw))*.012,-.7,.7);
    this.hands[0].rotation.z=2.4-4.8*Math.min(1,Math.hypot(m.vx,m.vz)/80);
    this.hands[1].rotation.z=2.4-4.8*THREE.MathUtils.clamp(m.y/200,0,1);
    this.warning.emissiveIntensity=caution?1+.3*Math.sin(time*7):0;
  }
}