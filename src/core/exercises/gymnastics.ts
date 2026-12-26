import type {GymProfile} from './catalog';
import type {Kinematics} from '../kinematics';
export type GymFrame=Kinematics&{t:number};
export type GymRep={number:number;start:number;peak:number;end:number;complete:boolean;reason:string;transition:number|null;elbow:number|null;hip:number|null;shoulder:number|null;leftElbow:number|null;rightElbow:number|null;coverage:number};
type State={valid:boolean;hang:boolean;moving:boolean;top:boolean;transition:boolean};
const has=(...v:(number|null)[])=>v.every(n=>n!==null&&Number.isFinite(n));
/** Projected 2D reference heuristics; NOT contact or judging rules. */
export function gymState(f:GymFrame,ex:GymProfile):State{
 const e=f.elbow,h=f.hip,s=f.shoulderLevel,hand=f.handLevel;
 const legs=ex==='toes-to-bar'||ex==='hanging-knee-raise'||ex==='hanging-leg-raise';
 const base=has(e,s,hand)&&Math.abs(hand!)<=.45;
 if(!base)return {valid:false,hang:false,moving:false,top:false,transition:false};
 if(legs){
  const level=ex==='toes-to-bar'?f.toeLevel:ex==='hanging-knee-raise'?f.kneeLift:f.ankleLift;
  if(!has(h,level)||ex==='hanging-leg-raise'&&!has(f.knee))return {valid:false,hang:false,moving:false,top:false,transition:false};
  const hang=e!>=140&&s!<-.35&&h!>=145;
  const top=h!<=120&&(ex==='toes-to-bar'?Math.abs(level!)<=.22:ex==='hanging-knee-raise'?level!>=-.08:level!>=-.10&&f.knee!>=145);
  return {valid:true,hang,moving:h!<135,top,transition:false};
 }
 const upper=ex==='chest-to-bar'?f.chestLevel:f.mouthLevel;
 if(ex!=='bar-muscle-up'&&!has(upper))return {valid:false,hang:false,moving:false,top:false,transition:false};
 const hang=e!>=145&&s!<-.35;
 if(ex==='bar-muscle-up')return {valid:true,hang,moving:e!<135||s!>-.25,transition:s!>=.03&&e!<150,top:s!>=.20&&e!>=150};
 return {valid:true,hang,moving:e!<135,transition:false,top:upper!>=-.06&&e!<=125};
}
/** A rep is armed by a visible hang, then ascent, then supported top evidence.
 * A new rep needs a new hang. Long missing spans break the cycle.
 * Muscle-up additionally requires a visible bent-arm transition above the bar. */
export function analyzeGym(frames:GymFrame[],ex:GymProfile):GymRep[]{
 const reps:GymRep[]=[];let armed=false,hangSince:number|null=null,start=-1,topSince:number|null=null,peak=-1,transition:number|null=null,last=-1,lockedTop=false,validCount=0;
 const emit=(end:number,complete:boolean,reason:string)=>{
  if(start>=0&&end>start&&frames[end].t-frames[start].t>=.25){
   const f=frames[peak>=start?peak:end];
   reps.push({number:reps.length+1,start:frames[start].t,peak:f.t,end:frames[end].t,complete,reason,transition,elbow:f.elbow,hip:f.hip,shoulder:f.shoulder,leftElbow:f.leftElbow,rightElbow:f.rightElbow,coverage:validCount/(end-start+1)});
  }
  start=-1;peak=-1;transition=null;topSince=null;armed=false;hangSince=null;validCount=0;
 };
 for(let i=0;i<frames.length;i++){
  const f=frames[i],state=gymState(f,ex);
  if(last>=0&&f.t-frames[last].t>.25){
   if(start>=0)emit(last,false,'Разрыв наблюдений');armed=false;hangSince=null;topSince=null;
  }
  if(!state.valid){topSince=null;hangSince=null;continue}
  last=i;
  if(start<0){
   if(state.hang){hangSince=hangSince??f.t;if(f.t-hangSince>=.10-1e-7){armed=true;lockedTop=false}}
   else {hangSince=null;if(armed&&!lockedTop&&state.moving){start=i;validCount=1;armed=false;if(state.transition)transition=f.t;}}
   continue;
  }
  validCount++;
  if(state.transition&&transition===null)transition=f.t;
  if(state.top){
   if(topSince===null){topSince=f.t;peak=i}
   // One recorded top can be noise. Require two observations spanning at least 0.06s.
   if(f.t-topSince>=.06-1e-7&&(ex!=='bar-muscle-up'||transition!==null)){
    emit(i,true,'');lockedTop=true;continue;
   }
  }else{topSince=null;peak=-1}
  if(state.hang){emit(i,false,'Возврат в вис без подтверждённой верхней точки');hangSince=f.t;}
 }
 if(start>=0&&last>=0)emit(last,false,'Верхняя точка не подтверждена');
 return reps;
}
