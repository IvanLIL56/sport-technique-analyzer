import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGym,gymState,type GymFrame} from '../src/core/exercises/gymnastics.ts';
import {kinematics,referenceScale,smoothKinematics} from '../src/core/kinematics.ts';
const p=(x:number,y:number,visibility=1)=>({x,y,visibility});
const blank=kinematics([],100,200,0,.2, .15);
const hang={...blank,elbow:170,shoulderLevel:-.8,handLevel:0,mouthLevel:-.45,chestLevel:-1,hip:170,shoulder:170,knee:170,ankleLift:-1.6,kneeLift:-.6,toeLevel:-2};
const pull={...hang,elbow:115,shoulderLevel:-.45,mouthLevel:-.15};
const top={...pull,elbow:80,shoulderLevel:-.15,mouthLevel:.08};
const transition={...pull,elbow:105,shoulderLevel:.1};
const support={...hang,elbow:170,shoulderLevel:.5,mouthLevel:1};
const seq=(v:Partial<GymFrame>[])=>v.map((a,i)=>({...hang,...a,t:i*.1}));
test('counts pull-ups once per hang to top, no second count for held top',()=>{
 const r=analyzeGym(seq([hang,hang,hang,pull,pull,pull,top,top,top,top,pull,hang,hang,hang,pull,pull,pull,top,top]),'strict-pull-up');
 assert.equal(r.filter(x=>x.complete).length,2);
});
test('chest-to-bar uses chest proxy, not mouth',()=>{
 assert.equal(gymState({...top,t:0},'chest-to-bar').top,false);
 assert.equal(gymState({...top,chestLevel:0,t:0},'chest-to-bar').top,true);
});
test('muscle-up must have bent-arm transition and extended-arm support',()=>{
 const a=analyzeGym(seq([hang,hang,hang,pull,pull,transition,transition,support,support,support]),'bar-muscle-up');
 assert.equal(a.filter(x=>x.complete).length,1);assert.equal(a[0].transition,.5);
 const b=analyzeGym(seq([hang,hang,hang,pull,pull,pull,support,support,support]),'bar-muscle-up');
 assert.equal(b.filter(x=>x.complete).length,0);
});
test('toes-to-bar requires foot near bar and hip flexion, no partial leg raises',()=>{
 const raised={...hang,hip:100,toeLevel:-.8};
 const high={...raised,hip:65,toeLevel:.03};
 assert.equal(analyzeGym(seq([hang,hang,hang,raised,raised,raised,high,high]),'toes-to-bar').filter(x=>x.complete).length,1);
 assert.equal(analyzeGym(seq([hang,hang,hang,raised,raised,raised,raised,raised]),'toes-to-bar').filter(x=>x.complete).length,0);
 assert.equal(gymState({...raised,t:0,ankleLift:.1,knee:100},'hanging-leg-raise').top,false);
});
test('missing tracking and one-frame top cannot produce a complete repetition',()=>{
 const gap={...hang,handLevel:null};
 assert.equal(analyzeGym(seq([hang,hang,hang,pull,pull,pull,gap,gap,gap,gap,top,top]),'kipping-pull-up').filter(x=>x.complete).length,0);
 assert.equal(analyzeGym(seq([hang,hang,hang,pull,pull,pull,top,pull,hang,hang]),'butterfly-pull-up').filter(x=>x.complete).length,0);
});
test('angles and bar levels honor landmark visibility and aspect; smoothing preserves gaps',()=>{
 const points=Array.from({length:33},()=>p(0,0,0));points[11]=p(.5,.4);points[13]=p(.5,.3);points[15]=p(.5,.2);points[23]=p(.5,.6);points[9]=p(.5,.34);
 const scale=referenceScale([points],100,200,0)!;
 const a=kinematics(points,100,200,0,.2,scale);
 assert.ok(Math.abs(a.elbow!-180)<1e-6);assert.ok(Math.abs(a.handLevel!)<1e-6);assert.ok(Math.abs(a.shoulderLevel!+1)<1e-6);
 assert.equal(a.rightElbow,null);
 const f=smoothKinematics([{...a,t:0},{...a,t:.1,elbow:null},{...a,t:.2,elbow:20}]);
 assert.equal(f[1].elbow,null);assert.equal(f[2].elbow,20);
});
