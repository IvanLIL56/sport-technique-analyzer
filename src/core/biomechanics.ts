export type Point={x:number;y:number;z?:number;visibility?:number};
export type Side=0|1;
export type Angles={knee:number|null;hip:number|null;trunk:number|null;kneeVisibility:number;hipVisibility:number;trunkVisibility:number};
export const emptyAngles:Angles={knee:null,hip:null,trunk:null,kneeVisibility:0,hipVisibility:0,trunkVisibility:0};
const visibility=(p:Point|undefined)=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?(p.visibility??0):0;
export function angle(a:Point|undefined,b:Point|undefined,c:Point|undefined,w:number,h:number):number|null{
 if(!a||!b||!c||[a,b,c].some(p=>visibility(p)<0.6))return null;
 const x=(a.x-b.x)*w,y=(a.y-b.y)*h,u=(c.x-b.x)*w,v=(c.y-b.y)*h;
 const n=Math.hypot(x,y)*Math.hypot(u,v);
 return n?Math.acos(Math.max(-1,Math.min(1,(x*u+y*v)/n)))*180/Math.PI:null;
}
export function sideQuality(p:Point[],side:Side){return [11,23,25,27].reduce((s,i)=>s+visibility(p[i+side]),0)/4}
export function metrics(p:Point[],w:number,h:number,side:Side):Angles{
 if(!p.length)return {...emptyAngles};
 const [s,a,b,c]=[11,23,25,27].map(i=>p[i+side]);
 const kneeVisibility=Math.min(visibility(a),visibility(b),visibility(c));
 const hipVisibility=Math.min(visibility(s),visibility(a),visibility(b));
 const trunkVisibility=Math.min(visibility(s),visibility(a));
 return {knee:angle(a,b,c,w,h),hip:angle(s,a,b,w,h),trunk:a?angle(s,a,{x:a.x,y:a.y-1,visibility:1},w,h):null,kneeVisibility,hipVisibility,trunkVisibility};
}
export function bestSide(frames:Point[][]):Side {
 const score=(side:Side)=>frames.reduce((s,p)=>s+(p.length?( [11,23,25,27].every(i=>visibility(p[i+side])>=0.6)?2:0)+sideQuality(p,side):0),0);
 return score(1)>score(0)?1:0;
}
