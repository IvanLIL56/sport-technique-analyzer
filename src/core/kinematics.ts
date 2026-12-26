import {angle,metrics,type Angles,type Point,type Side} from './biomechanics.ts';
export type Kinematics=Angles&{elbow:number|null;shoulder:number|null;leftElbow:number|null;rightElbow:number|null;elbowVisibility:number;shoulderVisibility:number;handLevel:number|null;shoulderLevel:number|null;mouthLevel:number|null;chestLevel:number|null;toeLevel:number|null;kneeLift:number|null;ankleLift:number|null};
export const valid=(p:Point|undefined):p is Point=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility??0)>=.6;
const vis=(p:Point|undefined)=>valid(p)?p.visibility??0:0;
export function torsoScale(p:Point[],w:number,h:number,side:Side):number|null{
 const a=p[11+side],b=p[23+side];
 if(!valid(a)||!valid(b))return null;
 const n=Math.hypot((a.x-b.x)*w/h,a.y-b.y);
 return n>=.025&&n<1?n:null;
}
export function referenceScale(frames:Point[][],w:number,h:number,side:Side){
 const v=frames.flatMap(p=>{const s=torsoScale(p,w,h,side);return s===null?[]:[s]}).sort((a,b)=>a-b);
 return v.length?v[Math.floor(v.length/2)]:null;
}
export function preferredSide(frames:Point[][],indices:number[]):Side{
 const score=(side:Side)=>frames.reduce((s,p)=>s+indices.reduce((v,i)=>v+vis(p[i+side]),0)+(indices.every(i=>valid(p[i+side]))?2:0),0);
 return score(1)>score(0)?1:0;
}
export function kinematics(p:Point[],w:number,h:number,side:Side,barY:number|null,scale:number|null):Kinematics{
 const [s,e,hand,hip,knee,ankle,toe]=[11,13,15,23,25,27,31].map(i=>p[i+side]);
 const level=(a:Point|undefined)=>barY!==null&&scale&&valid(a)?(barY-a.y)/scale:null;
 const relative=(a:Point|undefined,b:Point|undefined)=>scale&&valid(a)&&valid(b)?(b.y-a.y)/scale:null;
 const sLevel=level(s),hLevel=level(hip);
 const mouth=level(p[9+side]);
 return {...metrics(p,w,h,side),elbow:angle(s,e,hand,w,h),shoulder:angle(hip,s,e,w,h),
 leftElbow:angle(p[11],p[13],p[15],w,h),rightElbow:angle(p[12],p[14],p[16],w,h),
 elbowVisibility:Math.min(vis(s),vis(e),vis(hand)),shoulderVisibility:Math.min(vis(hip),vis(s),vis(e)),
 handLevel:level(hand),shoulderLevel:sLevel,mouthLevel:mouth,chestLevel:sLevel!==null&&hLevel!==null?.8*sLevel+.2*hLevel:null,toeLevel:level(toe),kneeLift:relative(knee,hip),ankleLift:relative(ankle,hip)};
}
const keys=['knee','hip','trunk','elbow','shoulder','leftElbow','rightElbow','handLevel','shoulderLevel','mouthLevel','chestLevel','toeLevel','kneeLift','ankleLift'] as const;
/** Independent time median, without filling a missing measurement. */
export function smoothKinematics<T extends Kinematics&{t:number}>(frames:T[],window=.1):T[]{
 return frames.map((f,i)=>{
  const out={...f};
  for(const key of keys){
   const value=f[key];if(value===null)continue;
   const values=[value];
   for(const direction of [-1,1])for(let j=i+direction;j>=0&&j<frames.length;j+=direction){
    const x=frames[j];if(Math.abs(x.t-f.t)>window+1e-8||x[key]===null)break;values.push(x[key]!);
   }
   values.sort((a,b)=>a-b);const m=Math.floor(values.length/2);out[key]=values.length%2?values[m]:(values[m-1]+values[m])/2;
  }
  return out;
 });
}
