// Exercise analysis uses only timestamped measurements; it is independent of MediaPipe.
export type AngleFrame={t:number;knee:number|null;hip:number|null;trunk:number|null};
export type Phase='top'|'descent'|'bottom'|'ascent'|'unknown';
export type Rep={number:number;start:number;bottomStart:number;bottom:number;bottomEnd:number;end:number;complete:boolean;reason:string;kneeMin:number|null;hipAtBottom:number|null;trunkAtBottom:number|null;trunkMax:number|null;down:number;nearBottom:number;up:number;coverage:number};
export type SquatProfile='back-squat'|'front-squat';
export const profiles:Record<SquatProfile,string>={'back-squat':'Присед со штангой на спине','front-squat':'Фронтальный присед'};
const keys=['knee','hip','trunk'] as const;
const median=(x:number[])=>{const a=x.slice().sort((a,b)=>a-b);const m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2};
/** Time-window median, never fills gaps or uses measurements across a missing frame. */
export function smoothFrames<T extends AngleFrame>(frames:T[],window=0.1):T[]{
 return frames.map((f,i)=>{
  const out:AngleFrame={...f};
  for(const k of keys){
   const value=f[k];if(value===null)continue;
   const values=[value];
   for(const direction of [-1,1]){
    for(let j=i+direction;j>=0&&j<frames.length;j+=direction){
     const x=frames[j];if(Math.abs(x.t-f.t)>window+1e-8||x[k]===null)break;
     values.push(x[k]!);
    }
   }
   out[k]=median(values);
  }
  return {...f,...out};
 });
}
function makeRep(frames:AngleFrame[],start:number,end:number,complete:boolean,reason:string):Rep|null{
 const segment=frames.slice(start,end+1);
 const valid=segment.filter(f=>f.knee!==null);
 if(!valid.length)return null;
 const lowest=valid.reduce((a,b)=>a.knee!<=b.knee!?a:b);
 const kneeMin=lowest.knee!;
 // This is time within 5° of the minimum, not a claim that the athlete paused.
 const b=segment.indexOf(lowest);let a=b,c=b;
 while(a>0&&segment[a-1].knee!==null&&segment[a-1].knee!<=kneeMin+5)a--;
 while(c+1<segment.length&&segment[c+1].knee!==null&&segment[c+1].knee!<=kneeMin+5)c++;
 const trunks=segment.flatMap(f=>f.trunk===null?[]:[f.trunk]);
 return {number:0,start:segment[0].t,bottomStart:segment[a].t,bottom:lowest.t,bottomEnd:segment[c].t,end:segment.at(-1)!.t,complete,reason,kneeMin,hipAtBottom:lowest.hip,trunkAtBottom:lowest.trunk,trunkMax:trunks.length?Math.max(...trunks):null,down:segment[a].t-segment[0].t,nearBottom:segment[c].t-segment[a].t,up:complete?segment.at(-1)!.t-segment[c].t:0,coverage:segment.filter(f=>f.knee!==null&&f.hip!==null&&f.trunk!==null).length/segment.length};
}
/** A completed cycle needs a visible top, descent, bottom, and a return to the top.
 * Thresholds are detection heuristics, not technique standards. */
export function analyzeSquat(frames:AngleFrame[]):Rep[]{
 const reps:Rep[]=[];let armed=false,topSince:number|null=null,start=-1,deep=false,lastValid=-1;
 const emit=(end:number,complete:boolean,reason:string)=>{
  if(start>=0&&deep&&end>start){
   const r=makeRep(frames,start,end,complete,reason);
   if(r&&r.end-r.start>=0.45)reps.push({...r,number:reps.length+1});
  }
  start=-1;deep=false;topSince=null;armed=false;
 };
 for(let i=0;i<frames.length;i++){
  const f=frames[i];const k=f.knee;
  if(k===null){
   if(lastValid>=0&&f.t-frames[lastValid].t>0.25){
    if(start>=0)emit(lastValid,false,'Потеря измерений');
    armed=false;topSince=null;
   }
   continue;
  }
  if(lastValid>=0&&f.t-frames[lastValid].t>0.3){
   if(start>=0)emit(lastValid,false,'Разрыв измерений');
   armed=false;topSince=null;
  }
  lastValid=i;
  if(start<0){
   if(k>=150){topSince=topSince??f.t;if(f.t-topSince>=0.12)armed=true;}
   else {topSince=null;if(armed&&k<140){start=Math.max(0,i-1);deep=k<=110;armed=false;}}
  }else{
   if(k<=110)deep=true;
   if(k>=150){
    topSince=topSince??f.t;
    if(f.t-topSince>=0.12){
     const first=frames.findIndex(x=>x.t>=topSince!);
     emit(Math.max(start+1,first),deep,deep?'':'Нет глубокой фазы');
     topSince=f.t;armed=true;
    }
   }else topSince=null;
  }
 }
 if(start>=0&&deep&&lastValid>=0)emit(lastValid,false,'Нет подтверждённого возврата в верхнюю точку');
 return reps;
}
export function phaseAt(t:number,reps:Rep[]):Phase{
 const r=reps.find(x=>t>=x.start&&t<=x.end);
 if(!r)return 'unknown';
 if(t<r.bottomStart)return 'descent';
 if(t<=r.bottomEnd)return 'bottom';
 return 'ascent';
}
