import {Physics,solve,make,fly} from '../src/game/physics.ts';
import * as T from 'three';
const P=new Physics();await P.init();
for(const [d,h] of [[1.8,2.5],[4.19,2.5],[5.5,2.5],[7.24,2.55]])for(const deg of [46,52,58]){
 const p=new T.Vector3(d*.5,h,d*.866),s=solve(p,deg*Math.PI/180);const out=[];
 for(const e of [-.05,-.03,-.02,-.012,-.006,0,.006,.012,.02,.03,.05]){let ok=0,rim=0,N=5;for(let i=0;i<N;i++){P.clear();const L=make(s.dir,(i-2)*.002,deg*Math.PI/180,s.speed*(1+e),15);const b=P.launch(p,new T.Quaternion(),L,2,false);let f=0;for(let k=0;k<240*3.2&&!f;k++){P.step();if(b.floor)f=1}ok+=+b.scored;rim+=+(b.rim+b.board>0)}out.push(ok+(rim?'r'+rim:''))}
 console.log(d,deg,s.speed.toFixed(2),out.join(' '))}
P.clear();const b=P.launch(new T.Vector3(3,1.83,3),new T.Quaternion(),{v:new T.Vector3(),w:new T.Vector3()},0,false);let m=0;for(let k=0;k<400;k++){P.step();const t=b.body.translation();if(b.floor===1)m=Math.max(m,t.y)}console.log('drop 1.83 -> ',m);
const t0=performance.now();for(let k=0;k<2400;k++)P.step();console.log('ms/step',(performance.now()-t0)/2400);
{P.clear();const p=new T.Vector3(0,2.6,7.1),s=solve(p,52*Math.PI/180),L=make(s.dir,0,52*Math.PI/180,s.speed,15);const b=P.launch(p,new T.Quaternion(),L,3,false);let o='',mx=0;for(let k=0;k<700&&!b.floor;k++){P.step();const t=b.body.translation(),v=b.body.linvel();if(t.y<3.1&&t.y>2.2&&v.y<0){mx=Math.max(mx,Math.hypot(t.x,t.z));if(k%6===0)o+=`y${t.y.toFixed(2)} z${t.z.toFixed(2)} vy${v.y.toFixed(1)} vz${v.z.toFixed(1)}\n`}}console.log(o,'maxr',mx,b.scored)}
