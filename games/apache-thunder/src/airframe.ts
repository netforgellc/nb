import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Sim } from './sim';
import { TIERS } from './campaign';

const rubber = 0x121518, recess = 0x080b0d, paint = 0x30363c, lip = 0x495057, alloy = 0x848888;
const chalk = 0xd5d4bf, amber = 0xe5a33c, oxide = 0xb73b26, olive = 0x555a46, drab = 0x373d32;
const pi = Math.PI, v = (x:number,y:number,z:number) => new T.Vector3(x,y,z);
const up = v(0,1,0);
// Fine stipple and occasional scrub marks in the paint. Use local millimetres so
// the grain stays the same size across the cabin, down to individual bolt heads.
function coating() {
  const size=256, data=new Uint8Array(size*size*4);
  let seed=38231;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<data.length;i+=4) {
    const f=192+60*random();
    data[i]=data[i+1]=data[i+2]=f;data[i+3]=255;
  }
  for(let i=0;i<190;i++) {
    const x=random()*size,y=random()*size,len=2+random()**4*28,slope=random()-.5;
    for(let j=0;j<len;j++) {
      const k=4*((Math.floor(y+j*slope)&255)*size+(Math.floor(x+j)&255));
      data[k]=data[k+1]=data[k+2]=i%3?255:155;
    }
  }
  const map=new T.DataTexture(data,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}
const finish = new T.MeshStandardMaterial({map:coating(),vertexColors:true,roughness:.72,metalness:.24});

// Bake each rigid assembly once. Keep indices so bolts and tubing share their rim vertices.
class Parts {
  positions:number[] = [];
  normals:number[] = [];
  colors:number[] = [];
  indices:number[] = [];
  add(g:T.BufferGeometry, color:number, x:number,y:number,z:number) {
    const c = new T.Color(color), p = g.getAttribute('position'), n = g.getAttribute('normal');
    const start = this.positions.length / 3;
    for(let i=0;i<p.count;i++) {
      this.positions.push(x+p.getX(i),y+p.getY(i),z+p.getZ(i));
      this.normals.push(n.getX(i),n.getY(i),n.getZ(i));
      const f = .93 + .07*Math.cos(i*123 + start);
      this.colors.push(c.r*f,c.g*f,c.b*f);
    }
    if(g.index) for(let i=0;i<g.index.count;i++) this.indices.push(start+g.index.getX(i));
    else for(let i=0;i<p.count;i++) this.indices.push(start+i);
  }
  box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,r=0,rx=0,ry=0,rz=0) {
    const g = r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d);
    this.add(g.rotateX(rx).rotateY(ry).rotateZ(rz),c,x,y,z);
  }
  rod(c:number,a:T.Vector3,b:T.Vector3,r:number,end=r,sides=10) {
    const line = b.clone().sub(a), mid = a.clone().lerp(b,.5);
    const g = new T.CylinderGeometry(end,r,line.length(),sides);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,line.normalize()));
    this.add(g,c,mid.x,mid.y,mid.z);
  }
  beam(c:number,a:T.Vector3,b:T.Vector3,w:number,d:number,r=0) {
    const line = b.clone().sub(a), mid = a.clone().lerp(b,.5);
    const g = r ? new RoundedBoxGeometry(w,line.length(),d,1,r) : new T.BoxGeometry(w,line.length(),d);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,line.normalize()));
    this.add(g,c,mid.x,mid.y,mid.z);
  }
  stud(x:number,y:number,z:number,r=3) {
    this.rod(rubber,v(x,y-1,z),v(x,y+1,z),r*1.45);
    this.rod(alloy,v(x,y+1,z),v(x,y+2,z),r,r*.86,6);
    this.box(recess,x,y+2.2,z,r*1.5,.5,.8,0,0,x+z);
  }
  mesh(parent:T.Group,name:string) {
    const g = new T.BufferGeometry();
    g.setIndex(this.indices);
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3));
    const uv=new Float32Array(this.positions.length/3*2);
    for(let i=0,j=0;i<this.positions.length;i+=3,j+=2) {
      const x=this.positions[i],y=this.positions[i+1],z=this.positions[i+2];
      uv[j]=(x+.53*z)/112;uv[j+1]=(y+.83*z)/112;
    }
    g.setAttribute('uv',new T.BufferAttribute(uv,2));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    const mesh = new T.Mesh(g,finish);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
}

function canopy(p:Parts) {
  p.box(paint,0,305,-536,822,54,49,9);
  p.box(rubber,0,278,-554,800,13,18,5);
  p.box(lip,0,285,-512,796,4,5);
  for(let i=-6;i<=6;i++) p.rod(alloy,v(i*58,296,-515),v(i*58,296,-509),4,3,6);
  p.box(paint,0,337,55,830,28,1170);
  p.box(rubber,0,315,36,475,22,610,8);
  p.box(paint,0,301,36,449,12,585,4);
  for(let i=-7;i<=7;i++) p.box(recess,i*11,294,-132,6,3,117);
  for(const s of [-1,1]) {
    const x=403*s;
    // Windshield extrusion, glass channel, rubber seal and a separate inner flange.
    const post = (dx:number,dz:number,t:number) => v(s*(376+dx+24*t),-257+565*t,-688+dz+154*t);
    for(const [dx,dz,w,d,c] of [[0,0,49,45,paint],[-26,-9,13,21,rubber],[22,9,12,32,rubber],[-16,20,7,10,lip],[14,22,8,8,lip],[0,22,20,3,0x252b31]]) {
      p.beam(c,post(dx,dz,0),post(dx,dz,1),w,d,Math.min(3,w/3,d/3));
    }
    for(let i=0;i<10;i++) {
      const t=.046+i*.102;
      p.rod(rubber,post(0,22,t),post(0,25,t),6);
      p.rod(0x797d7d,post(0,25,t),post(0,28,t),4.2,3.8,6);
      p.rod(recess,post(0,28,t),post(0,28.6,t),1.7,1.7,6);
    }
    for(let i=0;i<35;i++) {
      const t=.02+((i*47)%97)*.0097;
      p.beam(i%4?0x686b6a:alloy,post(-17,25,t),post(-17,25,t+.004+(i%5)*.002),.6+i%3,.8);
    }
    p.beam(paint,post(-5,0,.86),v(s*319,300,-540),32,38,5);
    // Hinged side-window lock with a contrasting witness stripe.
    const pin=post(0,31,.55);
    p.box(rubber,pin.x,pin.y,pin.z,21,48,14,4,.265);
    p.rod(lip,pin,post(0,47,.55),8,7,8);
    p.beam(oxide,post(0,45,.55),post(-8,45,.492),10,8,2);
    p.beam(amber,post(-5,50,.513),post(-6,50,.505),10,2);
    p.box(paint,x,296,20,47,68,1128,9);
    p.box(rubber,x,264,22,35,19,1120,5);
    p.box(paint,x,15,413,54,564,67,6);
    p.box(rubber,x,12,377,37,550,15,5);
    if(s>0) p.box(0x262b30,0,-160,466,884,1016,64);
    p.box(paint,s*422,-451,-116,34,405,1130);
    p.box(rubber,s*414,-248,-114,53,29,1118,7);
    p.box(lip,s*406,-237,-117,42,10,1118,3);
    p.box(paint,s*405,-233,-117,24,5,1115);
    for(let i=0;i<16;i++) p.stud(s*401,-230,-640+i*67);
    // Door latch, hinge pins and striped emergency release.
    for(const z of [-420,176]) {
      p.box(rubber,s*393,-221,z,33,27,79,4);
      p.rod(lip,v(s*392,-209,z-32),v(s*392,-209,z+32),10);
      for(const k of [-1,1]) p.box(paint,s*389,-218,z+k*23,33,32,12,3);
    }
    p.rod(paint,v(s*399,-231,-328),v(s*365,-197,-328),13);
    p.rod(rubber,v(s*365,-197,-335),v(s*365,-197,-212),9);
    for(let i=0;i<6;i++) p.rod(amber,v(s*365,-197,-302+i*15),v(s*365,-197,-295+i*15),9.4);
    p.box(oxide,s*365,-197,-216,22,22,15,4);
    p.box(paint,s*369,-445,-680,99,406,50);
    p.box(rubber,s*364,-233,-663,102,27,70,5);
    // Clamps on the overhead grab tube.
    p.rod(rubber,v(s*345,238,-386),v(s*345,238,-148),9);
    for(const z of [-378,-156]) p.rod(lip,v(s*345,238,z),v(s*395,292,z),10);
  }
  const blade=(t:number,dx=0,dz=0)=>v(-307-41*t+dx,-180+435*t,-680+119*t+dz);
  p.beam(rubber,blade(0),blade(1),8,11,2);
  p.beam(lip,blade(.02,1,6),blade(.98,1,6),3,3);
  for(const t of [.21,.79]) p.rod(paint,blade(.5,10,18),blade(t,0,5),3);
  for(const dx of [0,10]) p.rod(rubber,blade(.49,10+dx,18),blade(-.08,22+dx,23),3.6);
  p.rod(lip,blade(.5,10,12),blade(.5,10,28),8,7,6);
  p.box(paint,-290,-223,-668,78,48,55,7);
}

// A single pair of silk-screened legend strips; all hardware above them is three-dimensional.
function consoles(p:Parts,parent:T.Group) {
  const c = typeof document==='undefined' ? null : document.createElement('canvas');
  if(c){c.width=1024;c.height=2048;}
  const ctx=c?.getContext('2d');
  const legends = [
    ['ENGINE 1   /   ENGINE 2','START   IDLE   FLY','FUEL TRANSFER','AUX     MAIN    XFD','POWER','BATT    GEN    APU','HYDRAULICS','TEST    PRI    UTIL','LIGHTING','PNL    FLOOD   EXT'],
    ['COMMUNICATIONS','UHF    VHF    FM','INTERCOM','ICS    VOX   CALL','NAVIGATION','ADF    TAC    GPS','DEFENSIVE AIDS','RWR    IR    DISP','ENVIRONMENT','AIR   DEFOG   HTR']
  ];
  for(const s of [-1,1]) {
    const x=s*326, page=s<0?0:1;
    // Drop the forward ends below the instrument stack's sightline.
    p.box(0x202529,x,-539,-529,154,219,175,7);
    p.box(0x202529,x,-496,-14,154,309,862,12);
    p.box(rubber,x,-349,-14,148,37,855,6);
    for(const k of [-1,1]) p.box(lip,x+k*71,-332,-14,5,12,850,2);
    for(let i=0;i<5;i++) {
      const z=-342+i*164;
      p.box(i%2?0x373c40:paint,x,-330,z,134,10,160,3);
      for(const dx of [-57,57]) for(const dz of [-69,69]) p.stud(x+dx,-325,z+dz);
      if(ctx) {
        ctx.save(); ctx.translate(page*512+256, i*409.6+204.8); ctx.scale(512/134,409.6/164);
        ctx.strokeStyle='#aaa997';ctx.lineWidth=.65;ctx.strokeRect(-49,-69,98,135);
        ctx.fillStyle='#e1dfcb';ctx.textAlign='center';ctx.font='bold 8px monospace';
        ctx.fillText(legends[page][2*i],0,-56,93);ctx.fillText(legends[page][2*i+1],0,-34,92);
        ctx.fillText('OFF     OFF     OFF',0,5,96);ctx.fillText('MIN           MAX',0,55,95);
        for(let j=-5;j<=5;j++) {ctx.save();ctx.translate(0,39);ctx.rotate(j*.44);ctx.fillRect(-.6,-25,1.2,j%5?3:6);ctx.restore();}
        ctx.restore();
      }
      for(let k=-1;k<=1;k++) {
        const a=x+31*k, b=z-16;
        p.rod(rubber,v(a,-325,b),v(a,-322,b),10);
        p.rod(alloy,v(a,-322,b),v(a,-318,b),7,6,6);
        const dir=(i+k+page)%3? -8:8;
        p.rod(alloy,v(a,-319,b),v(a,-300,b+dir),2,3.5);
        p.rod(i===0&&k===0?oxide:chalk,v(a,-306,b+dir*.65),v(a,-298,b+dir),3.5);
      }
      p.rod(recess,v(x,-325,z+39),v(x,-321,z+39),19);
      p.rod(0x222528,v(x,-321,z+39),v(x,-300,z+39),16,14,12);
      const angle=Math.sin(i+s)*1.9;
      p.box(chalk,x+6*Math.sin(angle),-299,z+39-6*Math.cos(angle),2,2,13,0,0,-angle);
      for(const k of [-1,1]) {
        p.box(recess,x+36*k,-322,z+30,15,7,17,2);
        p.box((i+k+page)%3?0x78aa79:amber,x+36*k,-318,z+30,10,3,8);
      }
    }
  }
  if(!c||!ctx) return;
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mat=new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:1});
  for(const s of [-1,1]) {
    const plane=new T.PlaneGeometry(134,820), uv=plane.getAttribute('uv');
    for(let i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)*.5+(s>0?.5:0));
    const mesh=new T.Mesh(plane,mat);mesh.receiveShadow=true;mesh.rotation.x=-pi/2;mesh.position.set(s*326,-324.6,-14);parent.add(mesh);
  }
}
function footwell(p:Parts) {
  p.box(0x24272a,0,-662,-110,840,24,1170);
  p.box(0x181b1f,0,-515,-684,650,270,42);
  p.box(paint,0,-523,-567,101,221,215,9);
  p.box(rubber,0,-524,-456,85,204,12,5);
  for(let i=0;i<18;i++) p.box(lip,0,-615+i*10,-448,69,3,5);
  for(const s of [-1,1]) {
    const x=s*139;
    p.box(rubber,x,-646,-363,157,11,479,6);
    for(let i=-7;i<=7;i++) p.box(paint,x+9*i,-639,-366,4,4,458);
    for(const k of [-1,1]) {
      p.box(lip,x+78*k,-640,-364,8,7,480);
      for(let i=0;i<6;i++) p.stud(x+78*k,-637,-581+i*87,2.4);
    }
    p.box(0x353933,s*118,-519,164,218,80,302,22);
    p.box(0x515143,s*100,-475,169,186,53,271,25);
    for(let i=0;i<4;i++) p.box(0x42443b,s*100,-449,75+55*i,157,3,3);
    p.box(rubber,s*224,-488,148,30,166,347,12);
    p.box(0x313634,s*230,-406,148,26,15,332,7);
    p.rod(lip,v(x,-637,-521),v(x,-624,-430),17);
  }
  p.box(rubber,0,-631,-207,145,37,148,9);
  p.box(lip,0,-611,-207,131,10,135,4);
  for(const x of [-54,54]) for(const z of [-263,-151]) p.stud(x,-606,z,4);
  for(let i=0;i<7;i++) {
    const y=-608+i*10, r=51-i*4;
    p.rod(rubber,v(0,y,-207),v(0,y+7,-207),r-4,r+2,18);
    p.rod(0x27292b,v(0,y+7,-207),v(0,y+11,-207),r+2,r-8,18);
  }
}

function pedal(parent:T.Group,s:number) {
  const p=new Parts();
  for(const k of [-1,1]) {
    p.rod(paint,v(37*k,0,0),v(37*k,123,-36),10);
    p.rod(alloy,v(37*k,0,-86),v(37*k,67,-16),5);
    p.rod(lip,v(37*k,130,-33),v(37*k,133,-99),7);
  }
  p.rod(lip,v(-63,126,-36),v(63,126,-36),13);
  p.box(paint,0,128,-62,101,17,74,5,.27);
  for(let i=-3;i<=3;i++) p.box(rubber,0,139-2.7*i,-63+i*10,90,6,6,0,.27);
  for(const x of [-51,51]) p.box(lip,x,134,-61,5,32,75,2,.27);
  const m=p.mesh(parent,s<0?'Left pedal':'Right pedal');m.position.set(139*s,-624,-437);return m;
}

function cyclic(parent:T.Group) {
  const p=new Parts();
  p.rod(lip,v(0,-20,0),v(0,136,-33),14,12,16);
  p.rod(rubber,v(0,116,-28),v(0,174,-17),16,19,16);
  p.rod(0x262a2c,v(0,166,-19),v(0,262,-42),22,19,16);
  for(let i=0;i<9;i++) p.rod(rubber,v(0,168+i*10,-19-i*2.4),v(0,172+i*10,-20-i*2.4),23-i*.35,23-i*.35,16);
  p.box(rubber,1,159,-16,57,19,59,8,-.18);
  p.box(paint,-4,275,-41,77,58,65,16,-.46);
  p.box(rubber,-4,285,-18,71,51,20,9,-.46);
  p.box(oxide,0,248,-66,21,34,12,4,-.15);
  for(const [x,y,z,r,c] of [[-19,293,-21,12,lip],[11,289,-18,9,oxide],[2,272,-9,7,alloy]]) {
    p.rod(recess,v(x,y,z),v(x,y+7,z+14),r+3,r+1,16);
    p.rod(c,v(x,y+7,z+14),v(x,y+11,z+22),r,r*.82,12);
  }
  for(const a of [0,pi/2]) p.box(chalk,-19,305,1,13,1,2,0,0,0,a);
  p.box(lip,-41,276,-34,17,23,21,5);
  p.box(amber,-48,275,-34,9,17,13,3);
  const m=p.mesh(parent,'Cyclic');m.position.set(0,-551,-207);return m;
}

function collective(parent:T.Group) {
  const p=new Parts();
  p.rod(lip,v(0,0,0),v(0,0,-277),14);
  p.rod(rubber,v(0,0,-175),v(0,0,-280),23,23,16);
  for(let i=0;i<12;i++) p.rod(paint,v(0,0,-180-i*8),v(0,0,-184-i*8),24,24,16);
  p.box(paint,0,5,-308,73,62,83,14);
  p.box(rubber,0,35,-308,65,12,75,5);
  for(const x of [-15,15]) for(const z of [-326,-298]) {
    p.rod(lip,v(x,40,z),v(x,44,z),12);
    p.rod(x<0?rubber:z===-326?oxide:chalk,v(x,44,z),v(x,51,z),9,8);
  }
  p.box(amber,32,17,-309,14,15,26,4);
  const m=p.mesh(parent,'Collective');m.position.set(-216,-397,79);return m;
}

function wing(p:Parts,s:number) {
  // Taper the trailing edge and leave the nose of every store visible from above.
  const wing=new RoundedBoxGeometry(1740,92,582,2,39), points=wing.getAttribute('position');
  for(let i=0;i<points.count;i++) {
    const t=.5+s*points.getX(i)/1740;
    points.setZ(i,points.getZ(i)*(1-.35*t)+t*89);
  }
  wing.computeVertexNormals();p.add(wing,olive,s*1290,-300,576);
  p.rod(drab,v(s*416,-292,291),v(s*2150,-292,482),27,22,16);
  for(let n=0;n<5;n++) {
    const x=568+n*358, start=314+n*39;
    p.box(drab,x*s,-253,609+n*18,3,4,483-n*36);
    for(let i=0;i<8;i++) p.rod(0x747765,v((x+9)*s,-255,start+64+i*37),v((x+9)*s,-250,start+64+i*37),3,3,6);
  }
  p.box(drab,2139*s,-298,660,68,119,470,25);
  p.box(s<0?0xb33626:0x428d69,2139*s,-298,446,59,57,63,19);
  for(const x of [1150,1850]) {
    p.box(drab,s*x,-365,504,111,147,406,19);
    p.box(0x242823,s*x,-424,433,169,44,453,8);
    for(const z of [258,525]) p.box(lip,s*x,-441,z,224,19,32,4);
  }
}

function pod(p:Parts,rounds:Parts,x:number) {
  const y=-604;
  p.rod(olive,v(x,y,-350),v(x,y,821),156,156,32);
  for(const z of [-332,-241,231,524,774]) p.rod(drab,v(x,y,z),v(x,y,z+18),161,161,32);
  p.rod(lip,v(x,y,-350),v(x,y,-375),156,149,32);
  for(let i=0;i<19;i++) {
    const a=i<=6?i*pi/3:i*pi/6, r=i===0?0:i<=6?56:110;
    const tube=(z:number)=>v(x+r*Math.cos(a),y+r*Math.sin(a),z);
    p.rod(rubber,tube(-374),tube(-385),25,24,12);
    p.rod(recess,tube(-384),tube(-386),21,21,12);
    rounds.rod(0x8b886e,tube(-386),tube(-449),19,13,12);
    rounds.rod(amber,tube(-447),tube(-471),13,4,10);
  }
}

function rails(p:Parts,rounds:Parts,x:number,air:boolean,count:number) {
  p.box(drab,x,-555,431,63,229,431,9);
  for(let i=0;i<count;i++) {
    const a=x+(i===4?0:i%2?118:-118), y=-520-Math.floor(i/2)*166;
    p.box(paint,x,y+67,357,i===4?81:311,31,365,6);
    p.box(lip,a,y+56,222,68,19,775,5);
    p.box(rubber,a,y+45,222,34,9,777);
    for(const z of [-118,58,374]) p.box(alloy,a,y+39,z,39,9,24);
    const r=air?36:54, nose=air?-662:-515;
    const body=(z:number)=>v(a,y,z);
    rounds.rod(air?0xb7b9b0:0x464a3a,body(nose+98),body(834),r,r,16);
    rounds.rod(air?lip:rubber,body(nose+99),body(nose+21),r,r*.6,16);
    rounds.rod(air?rubber:0x283436,body(nose+21),body(nose),r*.6,9,16);
    for(const z of [nose+128,nose+175,367]) rounds.rod(z===367?0x89563a:amber,body(z),body(z+16),r+1,r+1,16);
    for(const z of [nose+259,737]) for(const sign of [-1,1]) {
      rounds.box(air?alloy:drab,a+sign*(r+21),y,z,57,6,122,0,0,-sign*.32);
      rounds.box(air?alloy:drab,a,y+sign*(r+17),z,6,48,112,0,sign*.32);
    }
  }
}

function auxiliary(p:Parts,x:number,fuel:boolean) {
  const y=-617;
  if(fuel) {
    p.rod(olive,v(x,y,-387),v(x,y,855),166,166,24);
    p.rod(olive,v(x,y,-387),v(x,y,-640),166,83,24);
    p.rod(drab,v(x,y,-640),v(x,y,-700),83,23,24);
    p.rod(drab,v(x,y,854),v(x,y,1214),166,29,24);
    for(const z of [-349,245,507,797]) p.rod(drab,v(x,y,z),v(x,y,z+28),169,169,24);
    p.rod(rubber,v(x,-457,-184),v(x,-438,-184),38);
    p.rod(oxide,v(x,-438,-184),v(x,-430,-184),27);
  } else {
    p.box(olive,x,y,169,393,344,1402,70);
    p.box(drab,x,y,-523,316,273,71,35);
    p.box(0x1a282b,x,y+44,-554,251,106,26,11);
    for(const z of [-374,-125,143,649]) p.box(drab,x,y,z,401,357,23,8);
    for(const s of [-1,1]) {
      p.box(drab,x+s*194,y,-101,17,302,642,7);
      p.box(0x1a282b,x+s*202,y+55,-114,12,125,489,5);
      p.box(chalk,x+s*121,-442,-249,85,6,85);
      for(const w of [20,65]) p.box(oxide,x+s*121,-437,-249,w,5,85-w);
    }
  }
}

type Ammo = 'missiles'|'air'|'rockets';
interface Rack {
  kind:Ammo;
  order:number;
  stride:number;
  capacity:number;
  mesh:T.Mesh;
}

export class Airframe {
  readonly root=new T.Group();
  private stick=cyclic(this.root);
  private lever=collective(this.root);
  private pedals=[pedal(this.root,-1),pedal(this.root,1)];
  private stores=new T.Group();
  private racks:Rack[]=[];
  private fitted='';
  private lastTime=NaN;
  private lastYaw=0;
  private rudder=0;

  constructor() {
    const p=new Parts();
    canopy(p);footwell(p);consoles(p,this.root);
    p.box(paint,-217,-514,80,56,260,93,11);
    p.rod(lip,v(-250,-397,79),v(-187,-397,79),32);
    p.mesh(this.root,'Cabin');
    for(const s of [-1,1]) {
      const w=new Parts();wing(w,s);w.mesh(this.root,s<0?'Port stub':'Starboard stub');
    }
    this.root.add(this.stores);
  }

  private fit(s:Sim,capacity:number) {
    this.stores.traverse(o=>{if(o instanceof T.Mesh) o.geometry.dispose();});
    this.stores.clear();this.racks=[];
    const slots=s.gear.slots;
    // Sim pools ammunition by type. Empty matching stations in rotation, inner pair first.
    const counts={missiles:0,air:0,rockets:0};
    for(const station of [1,2,0,3]) {
      const kind=slots[slots.length>2?station:station-1];
      if(!kind) continue;
      const x=[-1850,-1150,1150,1850][station], p=new Parts(), rounds=new Parts();
      if(kind==='fuel'||kind==='cabin') auxiliary(p,x,kind==='fuel');
      else {
        if(kind==='rockets') pod(p,rounds,x);
        else rails(p,rounds,x,kind==='air',capacity);
        this.racks.push({kind,order:counts[kind]++,stride:0,capacity:kind==='rockets'?19:capacity,
          mesh:rounds.mesh(this.stores,`${kind} ammunition ${station}`)});
      }
      p.mesh(this.stores,`${kind} station ${station}`);
    }
    for(const rack of this.racks) rack.stride=counts[rack.kind];
  }

  update(s:Sim,time:number):void {
    const m=s.me, capacity=TIERS.rack[s.gear.ups.missiles];
    const key=s.gear.slots.join('/')+capacity;
    if(this.fitted!==key) {this.fit(s,capacity);this.fitted=key;}
    for(const {kind,order,stride,capacity,mesh} of this.racks) {
      const left=Math.floor((Math.floor(m[kind])+order)/stride);
      mesh.visible=left>0;
      mesh.geometry.setDrawRange(0,mesh.geometry.index!.count*Math.min(capacity,Math.max(0,left))/capacity);
    }
    const dt=time-this.lastTime, reset=!(dt>=0&&dt<.25), blend=reset?1:1-Math.exp(-12*dt);
    const delta=m.yaw-this.lastYaw;
    const rate=reset||dt===0?0:Math.atan2(Math.sin(delta),Math.cos(delta))/dt;
    this.lastTime=time;this.lastYaw=m.yaw;
    const sn=Math.sin(m.yaw), cs=Math.cos(m.yaw), flying=m.state==='flying';
    const limit=(n:number)=>T.MathUtils.clamp(n,-1,1);
    const forward=flying?limit((m.ax*sn+m.az*cs)/22+(m.vx*sn+m.vz*cs)/65):0;
    const right=flying?limit((m.az*sn-m.ax*cs)/23):0;
    this.stick.rotation.x+=(-.22*forward-this.stick.rotation.x)*blend;
    this.stick.rotation.z+=(-.25*right-this.stick.rotation.z)*blend;
    this.lever.rotation.x+=((flying?.32+.19*limit(m.vy/6):.03)-this.lever.rotation.x)*blend;
    this.rudder+=((flying?limit(rate/3):0)-this.rudder)*blend;
    this.pedals[0].rotation.x=-.28*this.rudder;
    this.pedals[1].rotation.x=.28*this.rudder;
  }
}
