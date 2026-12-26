import test from 'node:test';
import assert from 'node:assert/strict';
import {angle,metrics,bestSide} from '../src/core/biomechanics.ts';
import {AthleteTracker} from '../src/core/tracking.ts';
import {analyzeSquat,smoothFrames} from '../src/core/exercises/squat.ts';
const p=(x:number,y:number,visibility=1)=>({x,y,visibility});
function body(x:number,y:number){const a=Array.from({length:33},()=>p(0,0,0));a[23]=p(x-.015,y);a[24]=p(x+.015,y);a[11]=p(x-.015,y-.15);a[12]=p(x+.015,y-.15);a[25]=p(x,y+.10);a[26]=p(x+.02,y+.10);a[27]=p(x,y+.22);a[28]=p(x+.02,y+.22);return a}
test('angles and visibility',()=>{assert.equal(angle(p(.5,.2),p(.5,.5),p(.8,.5),100,200),90);assert.equal(angle(p(.5,.2,.3),p(.5,.5),p(.8,.5),100,200),null);assert.equal(metrics([],100,200,0).knee,null);assert.equal(bestSide([body(.5,.5)]),0)});
test('identity lock rejects a distant bystander and does not resume after loss',()=>{const t=new AthleteTracker({x:.72,y:.5},1);const athlete=body(.72,.5),other=body(.25,.5);assert.equal(t.match([other,athlete],0).p,athlete);assert.equal(t.match([other],.1).status,'missing');assert.equal(t.match([other,body(.72,.55)],.2).status,'matched');assert.equal(t.match([other],1.6).status,'lost');assert.equal(t.match([athlete],1.7).status,'lost')});
test('ambiguous selection is not accepted',()=>{const t=new AthleteTracker({x:.5,y:.5},1);assert.equal(t.match([body(.49,.5),body(.51,.5)],0).status,'ambiguous')});
const seq=(angles:(number|null)[])=>angles.map((knee,i)=>({t:i*.1,knee,hip:knee,trunk:knee===null?null:20}));
test('completed and incomplete cycles',()=>{const f=seq([170,170,170,155,135,110,80,65,65,80,110,140,160,165,170,170,170,160,130,100,70,65,90,110,110]);const r=analyzeSquat(f);assert.equal(r.length,2);assert.equal(r.filter(x=>x.complete).length,1);assert.equal(r[0].kneeMin,65);assert.equal(r[1].complete,false)});
test('smoothing preserves gaps and avoids treating unknown frames as valid',()=>{const f=seq([170,160,null,70,60]);const a=smoothFrames(f,.11);assert.equal(a[2].knee,null);assert.equal(a[1].knee,165);assert.equal(a[3].knee,65)});
test('a dropout in deepest phase cannot turn into a complete repetition',()=>{const f=seq([170,170,170,135,100,70,null,null,null,null,170,170,170]);const r=analyzeSquat(f);assert.equal(r.filter(x=>x.complete).length,0)});
