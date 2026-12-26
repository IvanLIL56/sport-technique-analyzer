import type {Point} from './biomechanics';
export type TrackStatus='matched'|'missing'|'ambiguous'|'lost';
type XY={x:number;y:number};
type Candidate={p:Point[];hip:XY;scale:number};
const distance=(a:XY,b:XY,aspect:number)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
function midpoint(points:(Point|undefined)[]):XY|null{
 const valid=points.filter((p):p is Point=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility??0)>=0.45);
 return valid.length?{x:valid.reduce((s,p)=>s+p.x,0)/valid.length,y:valid.reduce((s,p)=>s+p.y,0)/valid.length}:null;
}
function candidate(p:Point[],aspect:number):Candidate|null{
 const hip=midpoint([p[23],p[24]]),shoulder=midpoint([p[11],p[12]]);
 if(!hip||!shoulder)return null;
 const scale=distance(hip,shoulder,aspect);
 return scale>=0.025&&scale<=0.7?{p,hip,scale}:null;
}
/** Lock to the selected athlete's hip center. Never choose an arbitrary pose when a match is ambiguous. */
export class AthleteTracker{
 private previous:Candidate|null=null;
 private origin:Candidate|null=null;
 private lastTime:number|null=null;
 private lost=false;
 private tap:XY;
 private aspect:number;
 private lateralLimit:number;
 constructor(tap:XY,aspect:number,lateralLimit=1.25){this.tap=tap;this.aspect=aspect;this.lateralLimit=lateralLimit}
 match(poses:Point[][],t:number):{p:Point[];status:TrackStatus}{
  if(this.lost)return {p:[],status:'lost'};
  if(this.lastTime!==null&&t-this.lastTime>1.2){this.lost=true;return {p:[],status:'lost'}}
  const candidates=poses.map(p=>candidate(p,this.aspect)).filter((p):p is Candidate=>p!==null);
  const old=this.previous,origin=this.origin;
  const ranked=candidates.map(c=>{
   if(!old){return {c,score:distance(c.hip,this.tap,this.aspect)/c.scale}}
   const ratio=c.scale/old.scale;
   const movement=distance(c.hip,old.hip,this.aspect)/Math.max(old.scale,c.scale);
   const lateral=origin?Math.abs(c.hip.x-origin.hip.x)*this.aspect/origin.scale:0;
   // Squats are stationary in the horizontal plane. Use position AND torso size.
   if(ratio<0.52||ratio>1.9||lateral>this.lateralLimit||movement>0.85)return {c,score:Infinity};
   return {c,score:movement+0.6*Math.abs(Math.log(ratio))+0.12*lateral};
  }).filter(x=>Number.isFinite(x.score)&&x.score<=(old?0.98:1.05)).sort((a,b)=>a.score-b.score);
  if(!ranked.length)return {p:[],status:'missing'};
  if(ranked.length>1&&ranked[1].score-ranked[0].score<0.18)return {p:[],status:'ambiguous'};
  const c=ranked[0].c;
  if(!this.origin)this.origin=c;
  this.previous=c;this.lastTime=t;
  return {p:c.p,status:'matched'};
 }
}

