'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../zorifi-native-music.js');
const clone=value=>structuredClone(value),edit=(extra={})=>({operation:'humanize',timingMs:10,velocity:.08,seed:'take-1',...extra});
const source=(extra={})=>({schema:M.SCHEMA,instrument:'piano',duration:2,bpm:120,key:'C',scaleMode:'minor',seed:'fixture',locked:false,revision:1,notes:[{id:'a',start:.5,duration:.2,pitch:60,velocity:.5},{id:'b',start:1,duration:.2,pitch:64,velocity:.7}],...extra});
const close=(a,b,tolerance=1e-12)=>assert(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
test('humanize known seed writes bounded source times and relative velocity, retaining literal note order',()=>{
 const p=source(),before=clone(p),out=M.editPattern(p,edit());assert.deepEqual(p,before);assert.equal(out.revision,2);
 close(out.notes[0].start,.5072805291670375);close(out.notes[1].start,.9915951895457692);close(out.notes[0].velocity,.5102777727786452);close(out.notes[1].velocity,.6832436799127608);
 for(let i=0;i<p.notes.length;i++){assert.equal(out.notes[i].id,p.notes[i].id);assert.equal(out.notes[i].pitch,p.notes[i].pitch);assert.equal(out.notes[i].duration,p.notes[i].duration);assert(Math.abs(out.notes[i].start-p.notes[i].start)<=.01);assert(Math.abs(out.notes[i].velocity/p.notes[i].velocity-1)<=.08);}
});
test('same seed and original notes reproduce, independent of note array ordering and unrelated notes',()=>{
 const p=source(),a=M.editPattern(p,edit()),b=M.editPattern(p,edit());assert.deepEqual(a,b);const reverse=M.editPattern({...p,notes:[...p.notes].reverse()},edit());assert.deepEqual(reverse.notes,[...a.notes].reverse());
 const extra={id:'elsewhere',start:1.5,duration:.1,pitch:90,velocity:.3},more=M.editPattern({...p,notes:[extra,...p.notes]},edit());assert.deepEqual(more.notes.slice(1),a.notes);assert.notDeepEqual(M.editPattern(p,edit({seed:'take-2'})).notes,a.notes);
});
test('selected source IDs retain every unselected literal note and use the same stable per-ID variation',()=>{
 const p=source(),all=M.editPattern(p,edit()),only=M.editPattern(p,edit({noteIds:['b']}));assert.deepEqual(only.notes[0],p.notes[0]);assert.deepEqual(only.notes[1],all.notes[1]);
 const both=M.editPattern(p,edit({noteIds:['b','a']}));assert.deepEqual(both,all);
});
test('whole flam and roll families share source delta and velocity gain without detaching metadata',()=>{
 for(const [articulation,hits]of [['flam',2],['roll',8]]){let p=source({instrument:'hat',notes:[]});p=M.editPattern(p,{operation:'step',steps:16,bar:0,index:3,enabled:true,articulation,hits,velocity:.8});const all=p.notes.map(n=>n.id),out=M.editPattern(p,edit({noteIds:[...all].reverse()})),delta=out.notes[0].start-p.notes[0].start,gain=out.notes[0].velocity/p.notes[0].velocity;assert.equal(out.notes.length,hits);
  for(let i=0;i<hits;i++){close(out.notes[i].start-p.notes[i].start,delta);close(out.notes[i].velocity/p.notes[i].velocity,gain);assert.deepEqual(out.notes[i].drumStep,p.notes[i].drumStep);assert.equal(out.notes[i].duration,p.notes[i].duration);}
  for(const note of p.notes){const before=clone(p);assert.throws(()=>M.editPattern(p,edit({noteIds:[note.id]})),/complete drum articulation family/);assert.deepEqual(p,before);}
 }
});
test('source edges truncate feasible timing range and velocity1 truncates gain without clipping or deleting notes',()=>{
 const p=source({notes:[{id:'first',start:0,duration:.2,pitch:60,velocity:1},{id:'last',start:1.8,duration:.2,pitch:62,velocity:.9}]});
 for(let seed=0;seed<200;seed++){const out=M.editPattern(p,edit({timingMs:30,velocity:.2,seed:'edge-'+seed}));assert.equal(out.notes.length,2);assert(out.notes[0].start>=0&&out.notes[0].start<=.03);assert(out.notes[1].start>=1.77&&out.notes[1].start+out.notes[1].duration<=2+1e-14);assert(out.notes[0].velocity>=.8&&out.notes[0].velocity<=1);assert(out.notes[1].velocity>=.72&&out.notes[1].velocity<=1);}
});
test('silent velocities stay silent and zero timing/velocity or fully immovable silent notes refuse as no-ops',()=>{
 const p=source({notes:[{id:'silent',start:.5,duration:.2,pitch:60,velocity:0}]});const moved=M.editPattern(p,edit());assert.equal(moved.notes[0].velocity,0);assert.notEqual(moved.notes[0].start,p.notes[0].start);
 assert.throws(()=>M.editPattern(p,edit({timingMs:0})),/would not change/);assert.throws(()=>M.editPattern(source(),edit({timingMs:0,velocity:0})),/would not change/);
 const full=source({notes:[{id:'full',start:0,duration:2,pitch:60,velocity:0}]});assert.throws(()=>M.editPattern(full,edit()),/would not change/);full.notes[0].velocity=.5;const out=M.editPattern(full,edit());assert.equal(out.notes[0].start,0);assert.notEqual(out.notes[0].velocity,.5);
});
test('timing-only and velocity-only controls preserve the independently unrequested note channel',()=>{
 const p=source(),timing=M.editPattern(p,edit({velocity:0})),velocity=M.editPattern(p,edit({timingMs:0}));for(let i=0;i<p.notes.length;i++){assert.equal(timing.notes[i].velocity,p.notes[i].velocity);assert.equal(velocity.notes[i].start,p.notes[i].start);assert.notEqual(timing.notes[i].start,p.notes[i].start);assert.notEqual(velocity.notes[i].velocity,p.notes[i].velocity);}
});
test('pattern labels, source duration, original synthesis settings and MIDI pitches stay intact',()=>{
 const p=source({envelope:{attack:.01,decay:.1,sustain:.6,release:.03},amplitudeLfo:{waveform:'sine',clock:'beats',rate:1,depth:.2,phase:45},pitchVibrato:{clock:'hz',rate:3,depthCents:25,phase:0},toneFilter:{type:'lowpass',cutoffHz:1600,q:.707},filterLfo:{waveform:'triangle',clock:'hz',rate:2,depthOctaves:2,phase:90},scaleLock:{enabled:true,key:'C',scaleMode:'minor'},midiSource:{track:2,program:1},customLabel:'Keep me'}),out=M.editPattern(p,edit());for(const key of Object.keys(p).filter(k=>!['notes','revision'].includes(k)))assert.deepEqual(out[key],p[key]);
 const midi=M.parseMidi(M.midiFile([out]));assert.deepEqual(midi.patterns[0].notes.map(n=>n.pitch),out.notes.map(n=>n.pitch));for(let i=0;i<out.notes.length;i++){close(midi.patterns[0].notes[i].start,out.notes[i].start,60/p.bpm/480/2+1e-8);close(midi.patterns[0].notes[i].velocity,out.notes[i].velocity,1/127/2+1e-8);}
});
test('all original voices render real altered PCM at every supported rate without new tails or voices',()=>{
 for(const instrument of M.INSTRUMENTS)for(const rate of [22050,44100,48000]){const p=source({instrument}),out=M.editPattern(p,edit()),a=M.renderWav(p,{sampleRate:rate}),b=M.renderWav(out,{sampleRate:rate});assert.equal(a.frames,b.frames);assert.equal(b.duration,2);assert.equal(b.channels,1);assert(b.peak>0&&Number.isFinite(b.rms));assert.notDeepEqual(new Uint8Array(a.bytes),new Uint8Array(b.bytes));assert.equal(out.notes.length,p.notes.length);}
});
test('strict bounded parameters, IDs, seeds, locks and invalid source patterns refuse without mutation',()=>{
 const p=source(),before=clone(p);for(const bad of [{timingMs:-1},{timingMs:30.01},{timingMs:NaN},{timingMs:'10'},{velocity:-.1},{velocity:.201},{velocity:Infinity},{seed:''},{seed:'a'.repeat(81)},{seed:'bad seed'},{seed:'<script>'},{seed:'é'},{noteIds:[]},{noteIds:['a','a']},{noteIds:['unknown']},{noteIds:'a'},{extra:true}]){assert.throws(()=>M.editPattern(p,edit(bad)));assert.deepEqual(p,before);}
 assert.throws(()=>M.editPattern({...p,locked:true},edit()),/Unlock/);assert.throws(()=>M.editPattern({...p,notes:[]},edit()),/Add or select/);assert.throws(()=>M.editPattern({...p,notes:[{...p.notes[0],start:2}]},edit()),/within the pattern/);
});
test('jitter that would exceed existing simultaneous-voice budget refuses the entire source edit',()=>{
 const p=source({notes:[...Array.from({length:32},(_,i)=>({id:'left-'+i,start:.5,duration:.1,pitch:60+i,velocity:.5})),...Array.from({length:32},(_,i)=>({id:'right-'+i,start:.6,duration:.1,pitch:60+i,velocity:.5}))]}),before=clone(p);assert.doesNotThrow(()=>M.validatePattern(p));assert.throws(()=>M.editPattern(p,edit({timingMs:30,velocity:0})),/32 simultaneous voices/);assert.deepEqual(p,before);
});
test('existing maximum30000-note source is bounded and repeated application is a new reversible source edit',()=>{
 const p=source({duration:600,notes:Array.from({length:30000},(_,i)=>({id:'dense-'+i,start:i*.02,duration:.005,pitch:60,velocity:.5}))}),once=M.editPattern(p,edit({timingMs:1})),again=M.editPattern(once,edit({timingMs:1}));assert.equal(once.notes.length,30000);assert.equal(again.notes.length,30000);assert.notDeepEqual(once.notes,again.notes);assert.equal(once.revision,2);assert.equal(again.revision,3);assert.equal(p.notes[10].start,.2);
});
