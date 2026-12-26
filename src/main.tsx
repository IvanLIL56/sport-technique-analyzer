import React,{useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PoseLandmarker} from '@mediapipe/tasks-vision';
import {createPose} from './core/pose';
import {bestSide,type Point,type Side} from './core/biomechanics';
import {kinematics,preferredSide,referenceScale,smoothKinematics,torsoScale,type Kinematics} from './core/kinematics';
import {groups,isGym,isSquat,metricKeys,sidePoints,type Exercise,type MetricKey} from './core/exercises/catalog';
import {analyzeGym,type GymRep} from './core/exercises/gymnastics';
import {AthleteTracker,type TrackStatus} from './core/tracking';
import {analyzeSquat,phaseAt,type Rep} from './core/exercises/squat';
import {prepareVideo,seekFrame,describeVideoError} from './core/video';
import './style.css';

const VERSION='0.3.0', MODEL_VERSION='0.10.21';
type Mode='lite'|'heavy';
type Selection={x:number;y:number;t:number};
type RawFrame={t:number;mediaTime:number;p:Point[];tracking:TrackStatus};
type Sample=RawFrame&Kinematics;
type Run={mode:Mode;profile:Exercise;barY:number|null;name:string;start:number;end:number;w:number;h:number;complete:boolean;elapsed:number;id:string};
const labels:Record<MetricKey,string>={knee:'Колено',hip:'Тазобедренный',trunk:'Корпус',elbow:'Локоть',shoulder:'Плечо',leftElbow:'Левый локоть',rightElbow:'Правый локоть'};
const palette=['#38e5d0','#ffbd59','#c4a7ff','#f2f5f9','#f68ea2'];
const patterns=[undefined,'5 2','2 2','9 3','8 2 2 2'];
const phases={top:'Верхняя точка',descent:'Опускание',bottom:'Нижняя точка',ascent:'Подъём',unknown:'Вне выделенного повтора'};
const format=(v:number|null|undefined,d=0)=>v==null?'—':v.toFixed(d)+'°';
const seconds=(v:number)=>v.toFixed(2)+' с';
function nearest<T extends {t:number}>(frames:T[],t:number):T|null{
 if(!frames.length)return null;
 let l=0,r=frames.length-1;
 while(l<r){const m=Math.floor((l+r)/2);if(frames[m].t<t)l=m+1;else r=m}
 const a=frames[l],b=frames[Math.max(0,l-1)],f=Math.abs(a.t-t)<Math.abs(b.t-t)?a:b;
 return Math.abs(f.t-t)<=0.15?f:null;
}
function download(name:string,data:string,type:string){
 const u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
 a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000);
}
function csv(rows:(string|number|null|undefined)[][]){return rows.map(r=>r.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n')}
function Report({reps,jump}:{reps:Rep[];jump:(t:number)=>void}){
 const count=reps.filter(r=>r.complete).length;
 return <section><div className="section-head"><h2>Подход</h2><strong>{count} {count===1?'повтор':'повт.'}</strong></div>
 <p>{reps.length-count?('Незавершённых или неопределённых циклов: '+(reps.length-count)+'. '):''}Подсчёт по циклу «верх → низ → верх», после медианной фильтрации. Это не судейская оценка глубины.</p>
 {!reps.length&&<p>Полных циклов не выделено. Проверьте границы видео, выбор спортсмена и видимость суставов.</p>}
 <div className="rep-list">{reps.map(r=><article key={r.number} className="rep"><div className="section-head"><h3>Повтор {r.number}</h3><span className={r.complete?'tag':'tag caution'}>{r.complete?'Завершён':'Не подтверждён'}</span></div>
 {!r.complete&&<p>{r.reason}</p>}
 <div className="rep-grid"><div><small>Колено · минимум</small><strong>{format(r.kneeMin,1)}</strong></div><div><small>Таз · внизу</small><strong>{format(r.hipAtBottom,1)}</strong></div><div><small>Корпус · внизу</small><strong>{format(r.trunkAtBottom,1)}</strong></div><div><small>Корпус · максимум</small><strong>{format(r.trunkMax,1)}</strong></div></div>
 <div className="phase-grid"><div><small>Вниз</small><b>{seconds(r.down)}</b></div><div><small>Вблизи дна*</small><b>{seconds(r.nearBottom)}</b></div><div><small>Вверх</small><b>{r.complete?seconds(r.up):'—'}</b></div></div>
 <div className="rep-bottom"><span>Данные: {Math.round(r.coverage*100)}%</span><button onClick={()=>jump(r.bottom)}>Кадр {seconds(r.bottom)}</button></div>
 </article>)}</div>
 {reps.length>0&&<p>* Время, когда угол колена не более чем на 5° больше минимального. Не равнозначно фактической паузе.</p>}</section>;
}

function GymReport({reps,profile,jump}:{reps:GymRep[];profile:Exercise;jump:(t:number)=>void}){
 const count=reps.filter(r=>r.complete).length;
 return <section><div className="section-head"><h2>Подход · бета</h2><strong>{count} повт.</strong></div>
 <p>Подтверждённые по 2D признакам циклы от виса до верхней точки. Не судейская оценка контакта с перекладиной или правильности техники. Стиль подтягивания выбирается вручную; классификация стиля пока не выполняется.</p>
 {!reps.length&&<p>Циклы не выделены. Проверьте начало в висе, линию перекладины и видимость тела.</p>}
 <div className="rep-list">{reps.map(r=><article key={r.number} className="rep"><div className="section-head"><h3>Повтор {r.number}</h3><span className={r.complete?'tag':'tag caution'}>{r.complete?'Подтверждён по 2D':'Не подтверждён'}</span></div>
 {!r.complete&&<p>{r.reason}</p>}
 <div className="rep-grid"><div><small>Локоть в кадре события</small><strong>{format(r.elbow,1)}</strong></div><div><small>Тазобедренный</small><strong>{format(r.hip,1)}</strong></div><div><small>Плечо</small><strong>{format(r.shoulder,1)}</strong></div><div><small>От начала движения</small><strong>{seconds(r.peak-r.start)}</strong></div></div>
 {profile==='bar-muscle-up'&&<><div className="rep-grid"><div><small>Левый локоть</small><strong>{format(r.leftElbow,1)}</strong></div><div><small>Правый локоть</small><strong>{format(r.rightElbow,1)}</strong></div></div>
 {r.transition!==null&&<div className="phase-grid"><div><small>До перехода</small><b>{seconds(r.transition-r.start)}</b></div><div><small>Переход → упор</small><b>{r.complete?seconds(r.peak-r.transition):'—'}</b></div><button onClick={()=>jump(r.transition!)}>Переход</button></div>}</>}
 <div className="rep-bottom"><span>Данные: {Math.round(r.coverage*100)}%</span><button onClick={()=>jump(r.peak)}>Кадр {seconds(r.peak)}</button></div></article>)}</div>
 {profile==='bar-muscle-up'&&<p>Разница углов рук не доказывает, что одна рука вышла раньше: для этого потребуется отдельная проверка перехода с фронтального ракурса.</p>}
 </section>
}


function App(){
 const video=useRef<HTMLVideoElement>(null),canvas=useRef<HTMLCanvasElement>(null),stage=useRef<HTMLDivElement>(null),stop=useRef(false);
 const [url,setUrl]=useState(''),[name,setName]=useState(''),[duration,setDuration]=useState(0),[mode,setMode]=useState<Mode>('lite'),[profile,setProfile]=useState<Exercise>('back-squat'),[barY,setBarY]=useState<number|null>(null),[barPicking,setBarPicking]=useState(false),[selection,setSelection]=useState<Selection|null>(null),[end,setEnd]=useState(0),[picking,setPicking]=useState(false),[preparing,setPreparing]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('Выберите видео'),[progress,setProgress]=useState(0),[raw,setRaw]=useState<RawFrame[]>([]),[live,setLive]=useState<Sample|null>(null),[position,setPosition]=useState(0),[run,setRun]=useState<Run|null>(null),[side,setSide]=useState<'auto'|'left'|'right'>('auto'),[filtered,setFiltered]=useState(true);
 const gym=isGym(profile),squat=isSquat(profile);
 const keys=metricKeys(profile);
 const series=keys.map((key,i)=>({key,label:labels[key],color:palette[i],dash:patterns[i]}));
 const resolvedSide:Side=useMemo(()=>side==='left'?0:side==='right'?1:isSquat(run?.profile??profile)?bestSide(raw.map(f=>f.p)):preferredSide(raw.map(f=>f.p),sidePoints(run?.profile??profile)),[side,raw,run,profile]);
 const scale=useMemo(()=>run?referenceScale(raw.map(f=>f.p),run.w,run.h,resolvedSide):null,[raw,run,resolvedSide]);
 const measured:Sample[]=useMemo(()=>raw.map(f=>({...f,...kinematics(f.p,run?.w??1,run?.h??1,resolvedSide,run?.barY??null,scale)})),[raw,run,resolvedSide,scale]);
 const smoothed=useMemo(()=>smoothKinematics(measured),[measured]);
 const samples=filtered?smoothed:measured;
 const reps=useMemo(()=>squat?analyzeSquat(smoothed):[],[smoothed,squat]);
 const gymReps=useMemo(()=>isGym(profile)?analyzeGym(smoothed,profile):[],[smoothed,profile]);
 const current=busy?live:nearest(samples,position);
 const matched=raw.filter(f=>f.tracking==='matched').length;
 const coverage=measured.filter(f=>keys.every(k=>f[k]!==null)).length;
 const intervals=squat?reps.map(r=>({...r,peak:r.bottom})):gymReps;
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
 function draw(p:Point[],mark?:Selection|null){
  const v=video.current,c=canvas.current;if(!v||!c)return;
  const scale=Math.min(1,1200/Math.max(1,v.videoWidth,v.videoHeight));
  const w=Math.round(v.videoWidth*scale),h=Math.round(v.videoHeight*scale);
  if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;
  const g=c.getContext('2d');if(!g||!w||!h)return;
  g.clearRect(0,0,w,h);g.strokeStyle='#38e5d0';g.fillStyle='#fff';g.lineWidth=Math.max(2,w/220);
  for(const {start,end} of PoseLandmarker.POSE_CONNECTIONS){
   const a=p[start],b=p[end];if(!a||!b||(a.visibility??0)<.6||(b.visibility??0)<.6)continue;
   g.beginPath();g.moveTo(a.x*w,a.y*h);g.lineTo(b.x*w,b.y*h);g.stroke();
  }
  for(const a of p){if((a.visibility??0)<.6)continue;g.beginPath();g.arc(a.x*w,a.y*h,Math.max(2,w/180),0,Math.PI*2);g.fill()}
  if(gym&&barY!==null){g.strokeStyle='#ffbd59';g.lineWidth=Math.max(2,w/250);g.setLineDash([8,5]);g.beginPath();g.moveTo(0,barY*h);g.lineTo(w,barY*h);g.stroke();g.setLineDash([])}
  if(mark){g.strokeStyle='#ffbd59';g.lineWidth=Math.max(3,w/120);g.beginPath();g.arc(mark.x*w,mark.y*h,Math.max(9,w/40),0,Math.PI*2);g.stroke();g.beginPath();g.moveTo(mark.x*w-w/24,mark.y*h);g.lineTo(mark.x*w+w/24,mark.y*h);g.moveTo(mark.x*w,mark.y*h-w/24);g.lineTo(mark.x*w,mark.y*h+w/24);g.stroke()}
 }
 useEffect(()=>{if(!busy){draw(current?.p??[],selection&&Math.abs(position-selection.t)<0.14&&!current?selection:null)}},[current,position,busy,selection,barY,gym]);
 function resetResult(){setRaw([]);setRun(null);setLive(null);setProgress(0)}
 function sync(){if(!busy)setPosition(video.current?.currentTime??0)}
 function jump(t:number){const v=video.current;if(v&&!busy){v.pause();v.currentTime=Math.max(0,Math.min(v.duration-0.001,t));}}
 function loadFile(f:File){setUrl(URL.createObjectURL(f));setName(f.name);resetResult();setDuration(0);setEnd(0);setSelection(null);setPicking(false);setBarY(null);setBarPicking(false);setPosition(0);draw([]);setStatus('Подготовка видео…')}
 async function beginSelection(){
  const v=video.current;if(!v||busy)return;
  setPreparing(true);
  try{await prepareVideo(v);setPosition(v.currentTime);setBarPicking(false);setPicking(true);setStatus('Коснитесь области таза выбранного спортсмена')}
  catch(e){setStatus(e instanceof Error?e.message:String(e))}finally{setPreparing(false)}
 }
 function pick(e:React.MouseEvent<HTMLButtonElement>){
  const v=video.current,box=stage.current;if(!v||!box||!v.videoWidth||!v.videoHeight)return;
  const r=box.getBoundingClientRect(),scale=Math.min(r.width/v.videoWidth,r.height/v.videoHeight);
  const w=v.videoWidth*scale,h=v.videoHeight*scale,x=(e.clientX-r.left-(r.width-w)/2)/w,y=(e.clientY-r.top-(r.height-h)/2)/h;
  if(x<0||x>1||y<0||y>1){setStatus('Коснитесь спортсмена внутри видео');return}
  if(barPicking){setBarY(y);setBarPicking(false);resetResult();setStatus('Линия перекладины отмечена.');return}
  const t=v.currentTime;if(v.duration-t<0.5){setStatus('Выберите кадр раньше, до начала движения');return}
  const mark={x,y,t};resetResult();setSelection(mark);setEnd(v.duration);setPicking(false);setPosition(t);draw([],mark);setStatus('Спортсмен выбран. Анализ начнётся с '+t.toFixed(2)+' с.')
 }
 async function analyze(){
  const v=video.current;if(!v||busy||!url||!selection||end-selection.t<0.5||(gym&&barY===null))return;
  setBusy(true);stop.current=false;resetResult();draw([]);
  let model:PoseLandmarker|undefined;const out:RawFrame[]=[];let complete=false,locked=false,liveSide:Side|null=null;
  const started=performance.now();const rec:Run={mode,profile,barY:gym?barY:null,name,start:selection.t,end,w:0,h:0,complete:false,elapsed:0,id:new Date().toISOString().replace(/[:.]/g,'-')};
  try{
   setStatus('Подготовка видео…');await prepareVideo(v);
   rec.w=v.videoWidth;rec.h=v.videoHeight;
   if(stop.current){setStatus('Анализ остановлен');return}
   setStatus('Загрузка модели…');model=await createPose(mode);
   const tracker=new AthleteTracker(selection,v.videoWidth/v.videoHeight,gym?2.5:profile==='snatch'||profile==='clean'||profile==='jerk'?2:1.25);
   const step=1/(mode==='lite'?10:30),length=end-selection.t;
   for(let i=0;i*step<length&&!stop.current;i++){
    const t=selection.t+i*step;
    await seekFrame(v,t);
    if(stop.current)break;
    const result=model.detectForVideo(v,i*step*1000);
    const match=tracker.match(result.landmarks,t);
    if(match.status==='matched')locked=true;
    const f:RawFrame={t,mediaTime:v.currentTime,p:match.p.map(p=>({x:p.x,y:p.y,z:p.z,visibility:p.visibility})),tracking:match.status};
    out.push(f);
    if(liveSide===null&&f.p.length)liveSide=side==='left'?0:side==='right'?1:preferredSide([f.p],sidePoints(profile));
    setLive({...f,...kinematics(f.p,rec.w,rec.h,liveSide??0,rec.barY,torsoScale(f.p,rec.w,rec.h,liveSide??0))});draw(f.p);setPosition(t);
    const pct=Math.min(99,Math.round((i*step+step)/length*100));setProgress(pct);
    setStatus('Анализ: '+pct+'%'+(match.status==='matched'?'':' · спортсмен не подтверждён'));
    if(!locked&&i*step>0.6)throw new Error('Не удалось подтвердить выбранного спортсмена. Выберите кадр до движения, отметьте таз и повторите.');
    if(match.status==='lost')throw new Error('Спортсмен потерян. Анализ остановлен, предыдущие кадры сохранены. Выберите более короткий отрезок или другой ракурс.');
    await new Promise(r=>setTimeout(r,0));
   }
   complete=!stop.current&&locked;
   if(complete)setProgress(100);
   setStatus(complete?'Анализ завершён · '+out.length+' кадров':'Анализ остановлен · '+out.length+' кадров');
  }catch(e){setStatus((e instanceof Error?e.message:String(e))+(out.length?' · кадры: '+out.length:''))}
  finally{
   v.pause();model?.close();setRun({...rec,complete,elapsed:(performance.now()-started)/1000});setRaw(out);setBusy(false);setLive(null);
  }
 }
 function stem(){return (name.replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N}_-]/gu,'_')||'video')+'-'+(run?.profile??profile)+'-'+(run?.mode??mode)+'-'+VERSION+'-'+(run?.id??'')}
 function exportFrames(){
  if(!run)return;
  const rows:(string|number|null|undefined)[][]=[['time_s','media_time_s','knee_deg','hip_deg','trunk_deg','knee_smooth_deg','hip_smooth_deg','trunk_smooth_deg','knee_visibility','hip_visibility','trunk_visibility','tracking','side','exercise','mode','target_hz','model_version','app_version','video_name','run_id','analysis_complete','range_start_s','range_end_s','elapsed_s','elbow_deg','shoulder_deg','left_elbow_deg','right_elbow_deg','elbow_smooth_deg','shoulder_smooth_deg','left_elbow_smooth_deg','right_elbow_smooth_deg','elbow_visibility','shoulder_visibility','bar_y_normalized','hand_level_torso','shoulder_level_torso','mouth_level_torso','chest_level_torso','toe_level_torso','knee_lift_torso','ankle_lift_torso']];
  measured.forEach((f,i)=>rows.push([f.t.toFixed(3),f.mediaTime.toFixed(3),f.knee?.toFixed(2),f.hip?.toFixed(2),f.trunk?.toFixed(2),smoothed[i].knee?.toFixed(2),smoothed[i].hip?.toFixed(2),smoothed[i].trunk?.toFixed(2),f.kneeVisibility.toFixed(3),f.hipVisibility.toFixed(3),f.trunkVisibility.toFixed(3),f.tracking,resolvedSide===0?'left':'right',run.profile,run.mode,run.mode==='lite'?10:30,MODEL_VERSION,VERSION,run.name,run.id,String(run.complete),run.start,run.end,run.elapsed.toFixed(2),f.elbow,f.shoulder,f.leftElbow,f.rightElbow,smoothed[i].elbow,smoothed[i].shoulder,smoothed[i].leftElbow,smoothed[i].rightElbow,f.elbowVisibility,f.shoulderVisibility,run.barY,f.handLevel,f.shoulderLevel,f.mouthLevel,f.chestLevel,f.toeLevel,f.kneeLift,f.ankleLift]));
  download(stem()+'-frames.csv',csv(rows),'text/csv;charset=utf-8');
 }
 function exportReps(){if(gym){download(stem()+'-reps.csv',csv([['rep','complete','reason','start_s','peak_s','end_s','transition_s','elbow_deg','hip_deg','shoulder_deg','left_elbow_deg','right_elbow_deg','coverage','exercise','mode','side','app_version','run_id'],...gymReps.map(r=>[r.number,String(r.complete),r.reason,r.start,r.peak,r.end,r.transition,r.elbow,r.hip,r.shoulder,r.leftElbow,r.rightElbow,r.coverage,profile,run?.mode,resolvedSide===0?'left':'right',VERSION,run?.id])]),'text/csv;charset=utf-8');return}if(!squat)return;download(stem()+'-reps.csv',csv([['rep','complete','reason','start_s','bottom_s','end_s','knee_min_deg','hip_at_bottom_deg','trunk_at_bottom_deg','trunk_max_deg','descent_s','near_bottom_s','ascent_s','coverage','exercise','mode','side','app_version','run_id'],...reps.map(r=>[r.number,String(r.complete),r.reason,r.start,r.bottom,r.end,r.kneeMin,r.hipAtBottom,r.trunkAtBottom,r.trunkMax,r.down,r.nearBottom,r.complete?r.up:null,r.coverage,run?.profile,run?.mode,resolvedSide===0?'left':'right',VERSION,run?.id])]),'text/csv;charset=utf-8')}
 function exportRaw(){if(run)download(stem()+'-landmarks.json',JSON.stringify({appVersion:VERSION,modelVersion:MODEL_VERSION,run,side:resolvedSide===0?'left':'right',coordinateSpace:'normalized image x,y; model relative z; visibility',referenceScale:scale,frames:raw,reps:squat?reps:gymReps}),'application/json')}
 const first=samples[0]?.t??0,last=samples.at(-1)?.t??0,span=Math.max(0.001,last-first),x=(t:number)=>Math.max(0,Math.min(360,(t-first)/span*360));
 const editable=!busy&&!preparing;
 return <main><header><small>SPORT TECHNIQUE · v{VERSION}</small><h1>Техника движения</h1><p>Локальный анализ силовых упражнений и гимнастики</p></header>
 <section><label className="field">Упражнение<select value={profile} disabled={!editable} onChange={e=>{setProfile(e.target.value as Exercise);setBarPicking(false);setPicking(false);resetResult()}}>{groups.map(g=><optgroup key={g.label} label={g.label}>{Object.entries(g.items).map(([id,label])=><option value={id} key={id}>{label}</option>)}</optgroup>)}</select></label>
 <label className="upload">Выбрать видео<input type="file" accept="video/*,.mov,.mp4" disabled={!editable} onChange={e=>{const f=e.target.files?.[0];if(f)loadFile(f)}}/></label>
 <div className="stage" ref={stage}><video ref={video} src={url||undefined} controls={!busy&&!picking&&!barPicking} preload="auto" playsInline onLoadedMetadata={()=>{const v=video.current;if(v&&Number.isFinite(v.duration)){setDuration(v.duration);setEnd(v.duration);setStatus('Видео загружено · '+v.duration.toFixed(1)+' с. Выберите спортсмена до первого повтора.')}}} onError={()=>{if(!busy&&video.current)setStatus(describeVideoError(video.current))}} onSeeked={sync} onTimeUpdate={sync}/><canvas ref={canvas}/>
 {(picking||barPicking)&&<button className="pick-layer" aria-label={barPicking?"Коснитесь перекладины":"Коснитесь таза спортсмена"} onClick={pick}><span>{barPicking?"Коснитесь горизонтальной перекладины":"Коснитесь таза спортсмена"}</span></button>}</div>
 <div className="selection-panel"><p>Перемотайте на кадр перед первым повтором и выберите спортсмена. Анализ начнётся с этого кадра.</p>
 <button className={selection?'selected':'primary'} disabled={!url||!editable||duration<=0} onClick={picking?()=>setPicking(false):beginSelection}>{picking?'Отменить выбор':selection?'Выбрать спортсмена заново':'Выбрать спортсмена касанием'}</button>
 {selection&&<><div className="range"><span>Начало <b>{seconds(selection.t)}</b></span><span>Конец <b>{seconds(end)}</b></span></div><div className="range-actions"><button disabled={!editable||picking||barPicking||position<=selection.t+0.5} onClick={()=>{setEnd(Math.min(duration,position));resetResult()}}>Конец здесь</button><button disabled={!editable||picking||barPicking} onClick={()=>{setEnd(duration);resetResult()}}>До конца видео</button></div></>}
 {gym&&<><p>До первого повторения покажите полный вис. Камера неподвижна, перекладина горизонтальна в кадре. Отметьте её высоту.</p><button className={barY!==null?'selected':'primary'} disabled={!selection||!editable||picking} onClick={()=>{if(barPicking){setBarPicking(false);return}video.current?.pause();setBarPicking(true);setStatus('Коснитесь перекладины на видео')}}>{barPicking?'Отменить отметку':barY!==null?'Уточнить линию перекладины':'Отметить перекладину касанием'}</button></>}
 </div>
 <div className="modes">{(['lite','heavy'] as const).map(m=><button key={m} disabled={!editable} className={mode===m?'active':''} onClick={()=>setMode(m)}>{m==='lite'?'Быстрый · 10 Гц':'Точный · 30 Гц'}</button>)}</div>
 <button className="primary" disabled={!selection||!editable||picking||barPicking||(gym&&barY===null)||end-selection.t<0.5} onClick={analyze}>Анализировать</button>{busy&&<><progress max="100" value={progress}/><button onClick={()=>{stop.current=true}}>Остановить</button></>}
 <p role="status">{status}</p></section>
 <section><div className="section-head"><h2>Биомеханика</h2>{current&&<span className="tag">{seconds(current.t)}</span>}</div>
 {raw.length>0&&!busy&&<><div className="quality"><span>Спортсмен: <b>{Math.round(matched/raw.length*100)}%</b></span><span>Углы: <b>{Math.round(coverage/raw.length*100)}%</b></span></div><p>Доля кадров с подтверждённым отслеживанием и доступными углами; не оценка точности.</p><label className="field">Сторона тела<select value={side} onChange={e=>setSide(e.target.value as typeof side)}><option value="auto">Авто · {resolvedSide===0?'левая':'правая'}</option><option value="left">Левая</option><option value="right">Правая</option></select></label><p>Одна сторона используется для всего подхода.</p></>}
 <div className="metrics">{series.map(s=><div key={s.key}><small>{s.label}</small><strong>{format(current?.[s.key])}</strong></div>)}</div>
 {current&&!busy&&squat&&<p>Фаза: {phases[phaseAt(current.t,reps)]}</p>}{current&&!busy&&profile==='bar-muscle-up'&&<p>Локти: левый {format(current.leftElbow)} · правый {format(current.rightElbow)}</p>}
 {samples.length>1&&!busy&&<><label className="filter"><input type="checkbox" checked={filtered} onChange={e=>setFiltered(e.target.checked)}/> Сглаживание графика</label><svg viewBox="0 0 360 190" className="chart" role="img" aria-label="Динамика углов" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();jump(first+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*span)}}>
 {intervals.map(r=><rect key={r.number} x={x(r.start)} y="0" width={Math.max(1,x(r.end)-x(r.start))} height="180" fill={r.complete?'#284038':'#514029'} opacity=".55"/>)}
 {[0,90,180].map(a=><g key={a}><line x1="0" x2="360" y1={180-a} y2={180-a} stroke="#536071"/><text x="2" y={Math.max(12,178-a)} fill="#aab8ca" fontSize="10">{a}°</text></g>)}
 {series.map(s=><path key={s.key} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash} d={samples.map((f,j)=>f[s.key]===null?'':((j===0||samples[j-1][s.key]===null?'M':'L')+x(f.t)+' '+(180-f[s.key]!))).join(' ')}/>)}
 {current&&<line x1={x(current.t)} x2={x(current.t)} y1="0" y2="180" stroke="#fff" strokeWidth="1.5"/>}</svg><div className="legend">{series.map(s=><span key={s.key}><svg width="24" height="10" viewBox="0 0 24 10" aria-hidden="true"><line x1="0" x2="24" y1="5" y2="5" stroke={s.color} strokeWidth="3" strokeDasharray={s.dash}/></svg>{s.label}</span>)}</div><div className="chart-meta"><span>{first.toFixed(1)} с</span><span>{last.toFixed(1)} с</span></div><input className="timeline" aria-label="Перемотка по проанализированному видео" type="range" min={first} max={last} step={0.033} value={Math.max(first,Math.min(last,position))} onChange={e=>jump(Number(e.target.value))}/><p>Коснитесь графика или перемещайте ползунок для перехода к кадру. Пустые участки означают отсутствие надёжного измерения.</p></>}
 </section>
 {raw.length>0&&!busy&&<>{squat?<Report reps={reps} jump={t=>{jump(t);stage.current?.scrollIntoView({behavior:"smooth",block:"center"})}}/>:gym?<GymReport profile={profile} reps={gymReps} jump={t=>{jump(t);stage.current?.scrollIntoView({behavior:"smooth",block:"center"})}}/>:<section><h2>Разбор движения · бета</h2><p>Доступны углы, покадровая перемотка и экспорт координат. Автоматическое выделение фаз и повторений этого упражнения пока не реализовано.</p></section>}<section><h2>Экспорт</h2><p>{run?.mode==='heavy'?'Heavy · 30 Гц':'Lite · 10 Гц'} · {raw.length} кадров · обработка {run?.elapsed.toFixed(1)} с{run?.complete?'':' · неполный анализ'}</p><div className="exports"><button onClick={exportFrames}>CSV по кадрам</button>{(squat||gym)&&<button onClick={exportReps}>CSV по повторениям</button>}<button onClick={exportRaw}>JSON с координатами суставов</button></div></section></>}
 <footer>Снимайте сбоку, держите всё тело в кадре и выбирайте спортсмена до первого повторения. Измерения 2D оценочные, особенно при перекрытии суставов штангой. Видео обрабатывается локально; модель загружается из сети.</footer></main>
}
createRoot(document.getElementById('root')!).render(<App/>);

