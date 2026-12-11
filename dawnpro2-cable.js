/* The first plug lines up with the DAC's USB-C port. Coordinates are millimetres. */
function buildDawnCable() {
  const materials = {
    shield: {color:[.68,.71,.74], metal:.92, rough:.24},
    shieldBack: {color:[.54,.53,.49], metal:.86, rough:.32},
    insert: {color:[.038,.041,.045], metal:.04, rough:.48},
    contact: {color:[.76,.56,.29], metal:.83, rough:.29},
    termination: {color:[.12,.14,.15], metal:.18, rough:.48},
    core: {color:[.56,.59,.63], metal:.75, rough:.34},
    coreLight: {color:[.65,.67,.68], metal:.78, rough:.31},
    jacket: {color:[.82,.87,.91], metal:0, rough:.23, opacity:.25},
    moulding: {color:[.78,.76,.70], metal:0, rough:.44, grain:.70, opacity:.55},
    relief: {color:[.81,.80,.75], metal:0, rough:.38, grain:.34, opacity:.47},
    stamp: {color:[.25,.24,.22], metal:0, rough:.57, decal:true},
  };
  const groups = Object.fromEntries(Object.keys(materials).map(key=>[key,[]]));
  const add=(a,b)=>a.map((v,i)=>v+b[i]);
  const sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const mul=(a,k)=>a.map(v=>v*k);
  const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
  const unit=a=>mul(a,1/(Math.hypot(...a)||1));
  function frame(point, axis, twist=0) {
    const forward=unit(axis);
    const width=unit(cross([0,1,0],forward));
    const top=cross(forward,width);
    const across=add(mul(width,Math.cos(twist)),mul(top,Math.sin(twist)));
    const up=add(mul(top,Math.cos(twist)),mul(width,-Math.sin(twist)));
    return {point, forward, across, up};
  }
  const at=(f,t,u,v)=>add(add(add(f.point,mul(f.forward,t)),mul(f.across,u)),mul(f.up,v));
  const radial=(f,u,v)=>unit(add(mul(f.across,u),mul(f.up,v)));
  function vertex(p,n,uv=[0,0]) { return {p,n,uv}; }
  function triangle(a,b,c,material,toward) {
    const face=cross(sub(b.p,a.p),sub(c.p,a.p));
    if (Math.hypot(...face)<1e-8) return;
    const order=dot(face,toward)<0 ? [a,c,b] : [a,b,c];
    order.forEach(({p,n,uv})=>groups[material].push(...p,...n,...uv));
  }
  function quad(a,b,c,d,material,toward) {
    triangle(a,b,c,material,toward);
    triangle(a,c,d,material,toward);
  }
  function ring(f,t,w,h,r,du=0,dv=0,tilt=0) {
    const x=w/2-r,y=h/2-r;
    return [[x,y],[-x,y],[-x,-y],[x,-y]].flatMap(([u,v],quadrant)=>
      Array.from({length:13},(_,i)=>{
        const a=(quadrant+i/12)*Math.PI/2;
        const c=Math.cos(a),s=Math.sin(a);
        return vertex(at(f,t,du+u+r*c,dv+v+r*s),
          unit(add(radial(f,c,s),mul(f.forward,tilt))));
      }));
  }
  function band(a,b,material,inside=false) {
    for (let i=0;i<a.length;i++) {
      const j=(i+1)%a.length;
      const face=unit(add(a[i].n,a[j].n));
      const normal=inside ? mul(face,-1) : face;
      const inv=point=>({...point,n:mul(point.n,-1)});
      if (inside) quad(inv(a[i]),inv(a[j]),inv(b[j]),inv(b[i]),material,normal);
      else quad(a[i],a[j],b[j],b[i],material,normal);
    }
  }
  function endFace(a,b,normal,material) {
    const flat=p=>({...p,n:normal});
    const center=b ? null : vertex(a.reduce((sum,v)=>add(sum,mul(v.p,1/a.length)),[0,0,0]),normal);
    a.forEach((point,i)=>{
      const j=(i+1)%a.length;
      if (b) quad(flat(point),flat(a[j]),flat(b[j]),flat(b[i]),material,normal);
      else triangle(flat(point),flat(a[j]),center,material,normal);
    });
  }
  function shell(f,sections,material,du=0,dv=0) {
    const rings=sections.map(([t,w,h,r,tilt])=>ring(f,t,w,h,r,du,dv,tilt));
    for (let i=1;i<rings.length;i++) band(rings[i-1],rings[i],material);
    endFace(rings[0],null,mul(f.forward,-1),material);
    endFace(rings.at(-1),null,f.forward,material);
  }
  const controls=[
    [[0,0,-40.1],[0,0,-56],[6,0,-79],[24,1,-79.5]],
    [[24,1,-79.5],[43,2,-80.03],[54,4,-68],[52,6,-53]],
    [[52,6,-53],[50,8,-38],[46,9,-36],[43,10,-24]],
  ];
  const path=controls.flatMap(([a,b,c,d],segment)=>Array.from({length:35},(_,i)=>{
    if (segment && !i) return null;
    const t=i/34,q=1-t;
    const p=add(add(mul(a,q*q*q),mul(b,3*q*q*t)),add(mul(c,3*q*t*t),mul(d,t*t*t)));
    const tangent=add(add(mul(sub(b,a),q*q),mul(sub(c,b),2*q*t)),mul(sub(d,c),t*t));
    const bend=Math.sin(Math.PI*(segment+t)/3)*.25;
    return frame(p,tangent,bend);
  }).filter(Boolean));
  const cores=[-1.83,-.61,.61,1.83];
  function ribbon(f) {
    return Array.from({length:64},(_,i)=>{
      const a=i*Math.PI/32,c=Math.cos(a),s=Math.sin(a),x=2.56*c;
      const edge=Math.min(1,Math.abs(s)*3.3);
      const channel=.91+.10*Math.cos((x+.61)*Math.PI*2/1.22);
      return vertex(at(f,0,x,Math.sign(s)*edge*channel*.76),radial(f,.26*c,s));
    });
  }
  function strands(f,offset) {
    return Array.from({length:12},(_,i)=>{
      const a=i*Math.PI/6,c=Math.cos(a),s=Math.sin(a);
      return vertex(at(f,0,offset+.39*c,.34*s),radial(f,c,s));
    });
  }
  const sheath=path.map(ribbon);
  for (let i=1;i<path.length;i++) band(sheath[i-1],sheath[i],'jacket');
  for (const [i,offset] of cores.entries()) {
    const core=path.map(f=>strands(f,offset));
    for (let j=1;j<core.length;j++) band(core[j-1],core[j],i%2 ? 'coreLight' : 'core');
  }

  function connector(f) {
    shell(f,[[0,5.35,1.72,.67,-.45],[.52,6.75,3.2,1.44,-.30],
      [.86,7.7,3.85,1.77],[1.35,7.92,4.1,1.90],
      [5.28,8.35,4.65,2.15,.23],[5.72,8.33,4.62,2.11]],'relief');
    // End-on, the broad top and bottom meet semicircular sides.
    shell(f,[[5.52,9.46,5.26,2.44,-.86],[5.65,9.78,5.54,2.56,-.58],
      [5.94,10.10,5.80,2.70,-.30],[6.30,10.22,5.93,2.77],
      [16.96,10.16,5.89,2.76],[17.56,10.10,5.83,2.73,.19],
      [17.89,9.97,5.72,2.68,.43],[18.10,9.80,5.57,2.61,.70],
      [18.22,9.63,5.43,2.55,.89]],'moulding');
    shell(f,[[9.0,6.5,1.85,.63],[10.8,7.4,2.25,.62],
      [16.65,7.65,2.25,.63]],'termination');
    shell(f,[[12.25,7.47,2.88,.84],[13.08,8.43,3.02,.88],
      [17.65,8.49,3.03,.88]],'shieldBack');
    shell(f,[[17.48,8.48,3.14,.90],[18.42,8.41,2.54,1.12]],'shield');
    for (const [i,offset] of cores.entries()) {
      shell(f,[[0,.70,.62,.29],[6.30,.72,.66,.30],[10.07,.73,.64,.30]],
        i%2?'coreLight':'core',offset);
      shell(f,[[8.86,.74,.70,.18],[10.4,.73,.79,.17],[11.78,.62,.50,.19]],'contact',offset,.22);
    }
    for (const side of [-1,1]) {
      shell(f,[[11.92,1.05,.65,.14],[13.60,1.42,.66,.15]],'termination',side*2.78,1.47);
      shell(f,[[14.3,1.1,.21,.10],[17.52,1.17,.20,.09]],'shield',side*2.80,1.55);
    }

    // USB-C male shell: a rolled metal mouth around the recessed contact liner.
    const base=ring(f,18.12,8.34,2.48,1.18);
    const outer=ring(f,23.88,8.32,2.45,1.18);
    const lip=ring(f,24.14,8.16,2.32,1.12,0,0,.52);
    const innerLip=ring(f,24.14,7.77,1.96,.94);
    const inner=ring(f,23.80,7.60,1.78,.86);
    const recessed=ring(f,20.02,7.54,1.74,.85);
    band(base,outer,'shield');
    band(outer,lip,'shield');
    endFace(lip,innerLip,f.forward,'shield');
    band(innerLip,inner,'shield',true);
    band(inner,recessed,'insert',true);
    endFace(recessed,null,f.forward,'insert');
    for (const side of [-1,1]) {
      for (let i=0;i<12;i++) {
        const x=(i-5.5)*.47;
        shell(f,[[20.58,.23,.09,.035],[22.62,.20,.07,.030]],'contact',x,side*.87);
      }
      shell(f,[[21.26,1.16,.025,.009],[22.92,1.10,.025,.009]],
        'shieldBack',side*2.53,1.229);
    }
    const mark=([u,v])=>vertex(at(f,16.88-u*10.48,v*4.0-2.0,2.975),f.up,[u,v]);
    const plane=[[0,0],[0,1],[1,1],[1,0]].map(mark);
    quad(...plane,'stamp',f.up);
  }
  connector(frame(path[0].point,mul(path[0].forward,-1)));
  connector(frame(path.at(-1).point,path.at(-1).forward));
  const freeLength=path.slice(1).reduce((sum,frame,i)=>sum+Math.hypot(...sub(frame.point,path[i].point)),0);
  return {groups,materials,freeLength};
}

function makeDawnCableStamp() {
  const canvas=document.createElement('canvas');
  canvas.width=1024;
  canvas.height=512;
  const ink=canvas.getContext('2d');
  ink.scale(1,512/384);
  ink.fillStyle='#fff';
  ink.font='500 168px "Century Gothic", "Segoe UI", sans-serif';
  ink.fillText('MOONDROP',35,176,954);
  ink.font='400 78px "Segoe UI", sans-serif';
  ink.fillText('Technology Co., Ltd.',41,294,890);
  return canvas;
}
if (typeof module !== 'undefined') module.exports={buildDawnCable};
