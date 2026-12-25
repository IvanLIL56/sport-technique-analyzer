import React,{useRef,useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {PoseLandmarker} from '@mediapipe/tasks-vision';
import {createPose} from './core/pose';
import {metrics,Point} from './core/biomechanics';
import {prepareVideo,seekFrame,describeVideoError} from './core/video';
import './style.css';
type Sample={t:number;p:Point[];knee:number|null;hip:number|null;trunk:number|null};
function App(){
 const video=useRef<HTMLVideoElement>(null),canvas=useRef<HTMLCanvasElement>(null),stop=useRef(false);
 const [url,setUrl]=useState(''),[mode,setMode]=useState<'lite'|'heavy'>('lite'),[busy,setBusy]=useState(false),[status,setStatus]=useState('Выберите видео сбоку'),[samples,setSamples]=useState<Sample[]>([]),[current,setCurrent]=useState<Sample|null>(null);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
 function draw(s:Sample|null){const v=video.current,c=canvas.current;if(!v||!c)return;const scale=Math.min(1,1200/Math.max(1,v.videoWidth,v.videoHeight));const w=Math.round(v.videoWidth*scale),h=Math.round(v.videoHeight*scale);if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;const g=c.getContext('2d');if(!g)return;g.clearRect(0,0,c.width,c.height);if(!s)return;g.strokeStyle='#38e5d0';g.fillStyle='#fff';g.lineWidth=Math.max(2,c.width/220);for(const {start,end} of PoseLandmarker.POSE_CONNECTIONS){const a=s.p[start],b=s.p[end];if(!a||!b||(a.visibility??0)<.6||(b.visibility??0)<.6)continue;g.beginPath();g.moveTo(a.x*c.width,a.y*c.height);g.lineTo(b.x*c.width,b.y*c.height);g.stroke()}for(const p of s.p){if((p.visibility??0)<.6)continue;g.beginPath();g.arc(p.x*c.width,p.y*c.height,Math.max(2,c.width/180),0,Math.PI*2);g.fill()}}
 function sync(){const t=video.current?.currentTime??0;const s=samples.length?samples.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b):null;const visible=s&&Math.abs(s.t-t)<=0.15?s:null;setCurrent(visible);draw(visible)}
 async function analyze(){
 const v=video.current;if(!v||busy||!url)return;
 setBusy(true);stop.current=false;setSamples([]);setCurrent(null);draw(null);
 let model:PoseLandmarker|undefined;const out:Sample[]=[];
 let complete=false;
 try{
  setStatus('Подготовка видео…');await prepareVideo(v);
  if(stop.current){setStatus('Анализ остановлен');return}
  setStatus('Загрузка модели…');model=await createPose(mode);
  const step=1/(mode==='lite'?10:30),duration=v.duration;
  for(let i=0;i*step<duration&&!stop.current;i++){
   const t=i*step;
   await seekFrame(v,t);
   if(stop.current)break;
   const result=model.detectForVideo(v,t*1000);
   const p=result.landmarks[0]??[];
   const m=p.length?metrics(p,v.videoWidth,v.videoHeight):{knee:null,hip:null,trunk:null};
   const s={t,p,...m};out.push(s);setCurrent(s);draw(s);
   setStatus('Анализ: '+Math.min(99,Math.round((t+step)/duration*100))+'%');
   await new Promise(r=>setTimeout(r,0));
  }
  complete=!stop.current;
  setStatus(complete?'Анализ завершён · '+out.length+' кадров':'Анализ остановлен · '+out.length+' кадров');
 }catch(e){setStatus((e instanceof Error?e.message:String(e))+(out.length?' Сохранены '+out.length+' обработанных кадров.':''))}
 finally{
  v.pause();model?.close();setSamples(out);setBusy(false);
 }
}
 function exportCsv(){const data=['time_s,knee_deg,hip_deg,trunk_deg',...samples.map(s=>[s.t.toFixed(3),s.knee?.toFixed(2)??'',s.hip?.toFixed(2)??'',s.trunk?.toFixed(2)??''].join(','))].join('\n');const u=URL.createObjectURL(new Blob([data],{type:'text/csv'}));const a=document.createElement('a');a.href=u;a.download='squat-analysis.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
 return <main><header><small>SPORT TECHNIQUE · v0.1.1</small><h1>Техника движения</h1><p>Приседания · локальный видеоанализ</p></header><section><label className="upload">Выбрать видео<input type="file" accept="video/*" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f){setUrl(URL.createObjectURL(f));setSamples([]);setCurrent(null);draw(null);setStatus('Подготовка видео…')}}}/></label><div className="stage"><video ref={video} src={url||undefined} controls={!busy} preload="auto" playsInline onLoadedMetadata={()=>{if(!busy){const v=video.current;if(v&&Number.isFinite(v.duration))setStatus('Видео загружено · '+v.duration.toFixed(1)+' с · '+v.videoWidth+'×'+v.videoHeight)}}} onLoadedData={()=>{if(!busy&&video.current&&!video.current.error){const v=video.current;setStatus('Видео готово · '+v.duration.toFixed(1)+' с')}}} onError={()=>{if(!busy&&video.current)setStatus(describeVideoError(video.current))}} onSeeked={()=>{if(!busy)sync()}} onTimeUpdate={()=>{if(!busy)sync()}}/><canvas ref={canvas}/></div><div className="modes">{(['lite','heavy'] as const).map(m=><button key={m} disabled={busy} className={mode===m?'active':''} onClick={()=>setMode(m)}>{m==='lite'?'Быстрый · 10 Гц':'Точный · 30 Гц'}</button>)}</div><button className="primary" disabled={!url||busy} onClick={analyze}>Анализировать</button>{busy&&<button onClick={()=>{stop.current=true}}>Остановить</button>}<p role="status">{status}</p></section><section><h2>Биомеханика</h2><div className="metrics">{(['knee','hip','trunk'] as const).map((k,i)=><div key={k}><small>{['Колено','Тазобедр.','Корпус'][i]}</small><strong>{current?.[k]!=null?Math.round(current[k]!)+'°':'—'}</strong></div>)}</div>{samples.length>1&&<><svg viewBox="0 0 360 190" className="chart" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();if(video.current)video.current.currentTime=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*samples.at(-1)!.t}}>{[0,90,180].map(a=><g key={a}><line x1="0" x2="360" y1={180-a} y2={180-a} stroke="#536071"/><text x="2" y={Math.max(12,178-a)} fill="#aab8ca" fontSize="10">{a}°</text></g>)}{(['knee','hip','trunk'] as const).map((k,i)=><path key={k} fill="none" stroke={['#38e5d0','#ffbd59','#c4a7ff'][i]} strokeWidth="2" strokeDasharray={i===1?"5 2":i===2?"2 2":undefined} d={samples.map((s,j)=>s[k]==null?'':((j===0||samples[j-1][k]==null?'M':'L')+(s.t/(samples.at(-1)!.t||1)*360)+' '+(180-s[k]!))).join(' ')}/>)}</svg><div className="legend" aria-label="Легенда графика"><span><i className="knee"/>Колено</span><span><i className="hip"/>Тазобедренный</span><span><i className="trunk"/>Корпус</span></div><div className="chart-meta"><span>0 с</span><span>{samples.at(-1)!.t.toFixed(1)} с</span></div><p>Кадр: {current?.t.toFixed(2)??'—'} с · измерения доступны для {Math.round(samples.filter(s=>s.knee!==null&&s.hip!==null&&s.trunk!==null).length/samples.length*100)}% обработанных кадров. Нажмите на график для перехода к кадру.</p><button onClick={exportCsv}>Экспорт CSV</button></>}</section><footer>Снимайте сбоку, держите всё тело в кадре. Углы являются оценочными 2D измерениями. Видео не отправляется на сервер; модель загружается из сети.</footer></main>
}
createRoot(document.getElementById('root')!).render(<App/>);