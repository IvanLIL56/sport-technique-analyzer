export type Point={x:number;y:number;visibility?:number};
export function angle(a:Point,b:Point,c:Point,w:number,h:number):number|null{
 if([a,b,c].some(p=>!p || (p.visibility??1)<0.6))return null;
 const x=(a.x-b.x)*w,y=(a.y-b.y)*h,u=(c.x-b.x)*w,v=(c.y-b.y)*h;
 const n=Math.hypot(x,y)*Math.hypot(u,v);return n?Math.acos(Math.max(-1,Math.min(1,(x*u+y*v)/n)))*180/Math.PI:null;
}
export function metrics(p:Point[],w:number,h:number){
 const side=[11,23,25,27].reduce((s,i)=>s+(p[i]?.visibility??0),0)>=[12,24,26,28].reduce((s,i)=>s+(p[i]?.visibility??0),0)?0:1;
 const [s,a,b,c]=[11,23,25,27].map(i=>p[i+side]);
 return {knee:angle(a,b,c,w,h),hip:angle(s,a,b,w,h),trunk:angle(s,a,{x:a.x,y:a.y-1},w,h)};
}