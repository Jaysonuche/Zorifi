/* Original procedural instruments. No cloud model, samples, microphone or second editor store. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZorifiNativeMusic=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const SCHEMA='zorifi.music-pattern/1',BLUEPRINT='zorifi.song-blueprint/1';
  const INSTRUMENTS=Object.freeze(['kick','snare','hat','bass','piano','pluck','pad']);
  const NOTES=Object.freeze(['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']);
  const SCALES=Object.freeze({minor:[0,2,3,5,7,8,10],major:[0,2,4,5,7,9,11],pentatonic:[0,3,5,7,10]});
  const CHORDS=Object.freeze(Object.fromEntries(Object.entries({major:[0,4,7],minor:[0,3,7],diminished:[0,3,6],augmented:[0,4,8],sus2:[0,2,7],sus4:[0,5,7],major7:[0,4,7,11],minor7:[0,3,7,10],dominant7:[0,4,7,10]}).map(([key,value])=>[key,Object.freeze(value)])));
  const clone=value=>structuredClone(value),finite=value=>typeof value==='number'&&Number.isFinite(value);
  function assert(value,message){if(!value)throw new TypeError(message);}
  const pitched=pattern=>!['kick','snare','hat'].includes(pattern.instrument);
  function validateEnvelope(envelope){
    assert(envelope&&typeof envelope==='object'&&!Array.isArray(envelope)&&Object.keys(envelope).length===4&&Object.keys(envelope).every(key=>['attack','decay','sustain','release'].includes(key)),'Use exactly attack, decay, sustain and release for the native envelope.');
    for(const key of ['attack','decay','release'])assert(finite(envelope[key])&&envelope[key]>=0&&envelope[key]<=10,'Envelope attack, decay and release must be 0–10 seconds.');
    assert(finite(envelope.sustain)&&envelope.sustain>=0&&envelope.sustain<=1,'Envelope sustain must be 0–1.');
    return envelope;
  }
  const LFO_BEATS=Object.freeze([.125,.25,.5,1,2,4,8,16]);
  function validateAmplitudeLfo(lfo){
    assert(lfo&&typeof lfo==='object'&&!Array.isArray(lfo)&&Object.keys(lfo).length===5&&Object.keys(lfo).every(key=>['waveform','clock','rate','depth','phase'].includes(key)),'Use exactly waveform, clock, rate, depth and phase for amplitude LFO.');
    assert(['sine','triangle'].includes(lfo.waveform)&&['hz','beats'].includes(lfo.clock),'Choose a sine or triangle amplitude LFO with Hz or beat clock.');
    assert(finite(lfo.rate)&&(lfo.clock==='hz'?lfo.rate>=.05&&lfo.rate<=20:LFO_BEATS.includes(lfo.rate)),'Use 0.05–20 Hz or a supported beat period: 0.125, 0.25, 0.5, 1, 2, 4, 8 or 16 quarter-note beats.');
    assert(finite(lfo.depth)&&lfo.depth>=0&&lfo.depth<=1,'Amplitude LFO depth must be 0–1.');
    assert(finite(lfo.phase)&&lfo.phase>=0&&lfo.phase<360,'Amplitude LFO phase must be at least 0 and below 360 degrees.');
    return lfo;
  }
  // Source-pattern clock is continuous across notes. Attenuation only, after
  // the original voice mixer/saturation and before its source-end fade. The
  // instrument carrier, ADSR, source duration and MIDI notes are unchanged.
  function amplitudeLfoGain(lfo,time,bpm){
    const frequency=lfo.clock==='beats'?bpm/(60*lfo.rate):lfo.rate,cycle=(time*frequency+lfo.phase/360)%1;
    const attenuation=lfo.waveform==='triangle'?1-Math.abs(cycle*2-1):.5-.5*Math.cos(Math.PI*2*cycle);
    return Math.max(0,Math.min(1,1-lfo.depth*attenuation));
  }
  function validatePitchVibrato(vibrato){
    assert(vibrato&&typeof vibrato==='object'&&!Array.isArray(vibrato)&&Object.keys(vibrato).length===4&&Object.keys(vibrato).every(key=>['clock','rate','depthCents','phase'].includes(key)),'Use exactly clock, rate, depthCents and phase for pitch vibrato.');
    assert(['hz','beats'].includes(vibrato.clock),'Choose Hz or beat clock for pitch vibrato.');
    assert(finite(vibrato.rate)&&(vibrato.clock==='hz'?vibrato.rate>=.05&&vibrato.rate<=20:LFO_BEATS.includes(vibrato.rate)),'Use 0.05–20 Hz or a supported beat period for pitch vibrato.');
    assert(finite(vibrato.depthCents)&&vibrato.depthCents>=0&&vibrato.depthCents<=100,'Pitch vibrato depth must be 0–100 cents.');
    assert(finite(vibrato.phase)&&vibrato.phase>=0&&vibrato.phase<360,'Pitch vibrato phase must be at least 0 and below 360 degrees.');
    return vibrato;
  }
  function validateToneFilter(filter){
    assert(filter&&typeof filter==='object'&&!Array.isArray(filter)&&Object.keys(filter).length===3&&Object.keys(filter).every(key=>['type','cutoffHz','q'].includes(key)),'Use exactly type, cutoffHz and q for the native tone filter.');
    assert(['lowpass','highpass'].includes(filter.type),'Choose a low-pass or high-pass native tone filter.');
    assert(finite(filter.cutoffHz)&&filter.cutoffHz>=20&&filter.cutoffHz<=7000,'Tone filter cutoff must be 20–7000 Hz.');
    assert(finite(filter.q)&&filter.q>=.1&&filter.q<=2,'Tone filter resonance Q must be 0.1–2.');
    return filter;
  }
  function validateFilterLfo(lfo,filter){
    assert(lfo&&typeof lfo==='object'&&!Array.isArray(lfo)&&Object.keys(lfo).length===5&&Object.keys(lfo).every(key=>['waveform','clock','rate','depthOctaves','phase'].includes(key)),'Use exactly waveform, clock, rate, depthOctaves and phase for filter LFO.');
    assert(filter,'Add a native tone filter before its filter LFO.');validateToneFilter(filter);
    assert(['sine','triangle'].includes(lfo.waveform)&&['hz','beats'].includes(lfo.clock),'Choose a sine or triangle filter LFO with Hz or beat clock.');
    assert(finite(lfo.rate)&&(lfo.clock==='hz'?lfo.rate>=.05&&lfo.rate<=20:LFO_BEATS.includes(lfo.rate)),'Use 0.05–20 Hz or a supported quarter-note beat period for filter LFO.');
    assert(finite(lfo.depthOctaves)&&lfo.depthOctaves>=0&&lfo.depthOctaves<=4,'Filter LFO depth must be 0–4 octaves.');
    assert(filter.cutoffHz/2**lfo.depthOctaves>=20,'The complete filter LFO sweep must stay at or above 20 Hz. Reduce depth or increase the tone-filter cutoff.');
    assert(finite(lfo.phase)&&lfo.phase>=0&&lfo.phase<360,'Filter LFO phase must be at least 0 and below 360 degrees.');
    return lfo;
  }
  // RBJ bilinear-transform low/high-pass biquad, per W3C Audio EQ Cookbook:
  // https://www.w3.org/TR/audio-eq-cookbook/ . These cutoff/Q bounds are
  // strictly below Nyquist at every supported synthesis rate. One continuous
  // transposed direct-form II state filters the mixed source before its original
  // tanh saturation, amplitude LFO and end fade; no tail or voice is added.
  // During exact-zero input, discard only state below1e-100 to avoid expensive
  // subnormal arithmetic in long silence, far below any encoded PCM precision.
  function toneFilterKernel(filter,sampleRate){
    const angle=2*Math.PI*filter.cutoffHz/sampleRate,c=Math.cos(angle),alpha=Math.sin(angle)/(2*filter.q),a0=1+alpha,high=filter.type==='highpass',b=(high?1+c:1-c)/2;
    return {b0:b/a0,b1:(high?-2:2)*b/a0,b2:b/a0,a1:-2*c/a0,a2:(1-alpha)/a0};
  }
  // Integrate the actual instantaneous frequency ratio exp(beta*sin(theta)).
  // Its Fourier/Bessel series converges rapidly for this <=100-cent range.
  // Six harmonics leave <1e-13 seconds integral error at the supported rates;
  // carriers therefore stay continuous without frequency*time jumps, a large
  // phase table or any extra source samples/voices. Unconfigured/zero depth
  // retains the original arithmetic path byte for byte.
  function vibratoKernel(vibrato,bpm){
    const beta=Math.LN2*vibrato.depthCents/1200,half=beta/2,omega=Math.PI*2*(vibrato.clock==='beats'?bpm/(60*vibrato.rate):vibrato.rate),bessel=[];
    for(let n=0;n<=6;n++){let term=1;for(let k=1;k<=n;k++)term*=half/k;let sum=term;for(let m=1;m<=8;m++){term*=half*half/(m*(m+n));sum+=term;}bessel.push(sum);}
    return {mean:bessel[0],omega,phase:vibrato.phase*Math.PI/180-Math.PI/2,coefficients:bessel.slice(1).map((value,index)=>2*value/((index+1)*omega))};
  }
  function vibratoNote(kernel,start){const angle=kernel.omega*start+kernel.phase;return {kernel,startAngle:angle,initial:kernel.coefficients.map((_,index)=>Math.sin((index+1)*angle))};}
  function vibratoTime(note,time){
    const {kernel}=note,angle=note.startAngle+kernel.omega*time,sine=Math.sin(angle),cosine=Math.cos(angle);let sn=sine,cn=cosine,value=kernel.mean*time;
    for(let i=0;i<kernel.coefficients.length;i++){value+=kernel.coefficients[i]*(sn-note.initial[i]);const next=sn*cosine+cn*sine;cn=cn*cosine-sn*sine;sn=next;}
    return value;
  }
  // Custom ADSR occupies the existing note window, including release. If the
  // attack+decay+release times exceed that window, compress all three by the same
  // factor. Sustain fills any remaining time and keeps its requested level.
  // Zero stages are instantaneous; positive release reaches zero on the final
  // sample. No tail extends note/MIDI/source duration or voice budgets.
  // Unconfigured patterns retain their original synthesis path byte for byte.
  function noteEnvelope(envelope,window){
    const total=envelope.attack+envelope.decay+envelope.release,scale=total>window?window/total:1;
    return {attack:envelope.attack*scale,decay:envelope.decay*scale,sustain:envelope.sustain,release:envelope.release*scale};
  }
  function envelopeLevel(envelope,time,window){
    const release=envelope.release,gate=window-release,held=Math.min(time,gate);
    let level=held<envelope.attack?held/envelope.attack:envelope.decay>0&&held<envelope.attack+envelope.decay?1-(1-envelope.sustain)*(held-envelope.attack)/envelope.decay:envelope.sustain;
    if(release>0&&time>=gate)level*=Math.max(0,(window-time)/release);
    return level;
  }
  function nearestScalePitch(pitch,key,scaleMode){
    assert(Number.isInteger(pitch)&&pitch>=0&&pitch<=127,'Use a MIDI pitch 0–127.');
    const allowed=new Set(SCALES[scaleMode].map(step=>(NOTES.indexOf(key)+step)%12));
    if(allowed.has(pitch%12))return pitch;
    for(let distance=1;distance<=12;distance++){const lower=pitch-distance,upper=pitch+distance;if(lower>=0&&allowed.has(lower%12))return lower;if(upper<=127&&allowed.has(upper%12))return upper;}
    throw new TypeError('No supported scale pitch was found.');
  }
  function lockedPitch(pattern,pitch){assert(Number.isInteger(pitch)&&pitch>=0&&pitch<=127,'Use a MIDI pitch 0–127.');return pattern.scaleLock?.enabled&&pitched(pattern)?nearestScalePitch(pitch,pattern.scaleLock.key,pattern.scaleLock.scaleMode):pitch;}
  function stepPitch(source,pitch,direction){
    const pattern=validatePattern(source);assert(Number.isInteger(pitch)&&pitch>=0&&pitch<=127&&[-1,1].includes(direction),'Choose a MIDI pitch and an up/down pitch step.');
    if(!pattern.scaleLock?.enabled||!pitched(pattern))return Math.max(0,Math.min(127,pitch+direction));
    for(let next=pitch+direction;next>=0&&next<=127;next+=direction)if(lockedPitch(pattern,next)===next)return next;
    return pitch;
  }
  function hash(text){let result=2166136261;for(const char of String(text)){result^=char.charCodeAt(0);result=Math.imul(result,16777619);}return result>>>0;}
  function random(seed){let value=hash(seed)||1;return()=>{value^=value<<13;value^=value>>>17;value^=value<<5;return(value>>>0)/4294967296;};}
  function validatePattern(pattern,{maxDuration=600}={}){
    assert(pattern&&pattern.schema===SCHEMA,'Unsupported native music pattern.');
    assert(INSTRUMENTS.includes(pattern.instrument),'Choose a supported native instrument.');
    if(pattern.envelope!==undefined)validateEnvelope(pattern.envelope);
    if(pattern.amplitudeLfo!==undefined)validateAmplitudeLfo(pattern.amplitudeLfo);
    if(pattern.toneFilter!==undefined)validateToneFilter(pattern.toneFilter);
    if(pattern.filterLfo!==undefined)validateFilterLfo(pattern.filterLfo,pattern.toneFilter);
    if(pattern.pitchVibrato!==undefined){validatePitchVibrato(pattern.pitchVibrato);assert(pitched(pattern),'Pitch vibrato requires bass, piano, pluck or pad. Remove it before choosing percussion.');}
    if(pattern.scaleLock!==undefined){const lock=pattern.scaleLock;assert(lock&&typeof lock==='object'&&!Array.isArray(lock)&&Object.keys(lock).every(k=>['enabled','key','scaleMode'].includes(k))&&typeof lock.enabled==='boolean'&&NOTES.includes(lock.key)&&Object.hasOwn(SCALES,lock.scaleMode),'Use a supported native scale-lock setting.');}
    assert(finite(pattern.duration)&&pattern.duration>=.05&&pattern.duration<=maxDuration,'Pattern duration exceeds the supported range.');
    assert(finite(pattern.bpm)&&pattern.bpm>=40&&pattern.bpm<=200,'Tempo must be 40–200 BPM.');
    assert(Array.isArray(pattern.notes)&&pattern.notes.length<=30000,'A pattern supports up to 30,000 notes.');
    const ids=new Set();
    for(const note of pattern.notes){
      assert(typeof note.id==='string'&&note.id.length<=100&&!ids.has(note.id),'Each note needs a unique ID.');ids.add(note.id);
      assert(finite(note.start)&&note.start>=0&&finite(note.duration)&&note.duration>=.005&&note.start+note.duration<=pattern.duration+.000001,'Keep notes within the pattern duration.');
      assert(Number.isInteger(note.pitch)&&note.pitch>=0&&note.pitch<=127&&finite(note.velocity)&&note.velocity>=0&&note.velocity<=1,'Use a MIDI pitch 0–127 and velocity 0–1.');
      if(note.drumStep!==undefined)assert(note.drumStep&&Object.keys(note.drumStep).every(k=>['anchorId','articulation'].includes(k))&&typeof note.drumStep.anchorId==='string'&&['flam','roll'].includes(note.drumStep.articulation),'Unsupported drum articulation note.');
    }
    const noteById=new Map(pattern.notes.map(n=>[n.id,n])),articulations=new Map();
    for(const note of pattern.notes)if(note.drumStep){const anchor=noteById.get(note.drumStep.anchorId);assert(anchor&&!anchor.drumStep&&anchor.pitch===note.pitch&&note.start>anchor.start,'A drum articulation needs its original earlier hit at the same pitch.');const hits=articulations.get(anchor.id)||[];hits.push(note.drumStep.articulation);articulations.set(anchor.id,hits);}
    for(const hits of articulations.values())assert(hits.every(kind=>kind===hits[0])&&(hits[0]==='flam'?hits.length===1:[1,2,3,5,7].includes(hits.length)),'A drum articulation supports a 2-hit flam or a 2, 3, 4, 6 or 8-hit roll.');
    assert(pattern.notes.reduce((sum,n)=>sum+n.duration,0)<=pattern.duration*16,'Pattern exceeds the native synthesis voice budget.');
    const events=pattern.notes.flatMap(n=>[{at:n.start,delta:1},{at:n.start+n.duration,delta:-1}]).sort((a,b)=>a.at-b.at||a.delta-b.delta);let voices=0;
    for(const event of events){voices+=event.delta;assert(voices<=32,'Pattern exceeds 32 simultaneous voices.');}
    return clone(pattern);
  }
  function compose(options={}){
    const duration=options.duration??30,bpm=options.bpm??110,key=options.key??'A',scaleMode=options.scaleMode??'minor',timeSignature=options.timeSignature??'4/4';
    assert(finite(duration)&&duration>=5&&duration<=600,'Choose an exact native duration between 5 and 600 seconds.');
    assert(finite(bpm)&&bpm>=40&&bpm<=200,'Tempo must be 40–200 BPM.');
    assert(NOTES.includes(key)&&SCALES[scaleMode],'Choose a supported key and scale.');
    assert(['4/4','3/4','6/8'].includes(timeSignature),'Choose 4/4, 3/4 or 6/8 time.');
    assert(!options.vocals||options.vocals==='instrumental','Native instruments do not generate a singing voice. Select instrumental.');
    const seed=String(options.seed??options.prompt??'Zorifi original').slice(0,1500),rng=random(seed),beat=60/bpm,beats=timeSignature==='3/4'?3:timeSignature==='6/8'?3:4,bar=beats*beat;
    const genre=String(options.genre||'cinematic').slice(0,50),afro=/afro|amapiano|highlife/i.test(genre+' '+seed),ambient=/ambient|cinematic/i.test(genre),swing=options.groove==='swing'?.12:afro?.055:0;
    const leads=[...new Set((options.selectedInstruments||['piano']).map(item=>item==='strings'?'pad':item==='piano'?'piano':'pluck'))].slice(0,2);
    const instruments=[...(options.rhythm==='ambient-none'?[]:['kick','snare','hat']),...(options.bassline==='none'?[]:['bass']),...leads];
    const sections=[{id:'intro',name:'Intro',start:0,end:duration*.16,energy:.45},{id:'build',name:'Build',start:duration*.16,end:duration*.36,energy:.7},{id:'hook',name:'Hook',start:duration*.36,end:duration*.83,energy:1},{id:'outro',name:'Outro',start:duration*.83,end:duration,energy:.5}];
    const tonic=NOTES.indexOf(key),scale=SCALES[scaleMode],degree=n=>{const oct=Math.floor(n/scale.length),index=((n%scale.length)+scale.length)%scale.length;return scale[index]+12*oct;};
    const patterns=instruments.map(instrument=>({schema:SCHEMA,instrument,duration,bpm,key,scaleMode,timeSignature,seed:seed+':'+instrument,locked:false,revision:1,notes:[]}));
    const add=(p,time,length,pitch,velocity)=>{if(time<0||time>=duration-.01)return;const available=Math.min(length,duration-time);if(available>=.005)p.notes.push({id:p.instrument+'-'+p.notes.length,start:Number(time.toFixed(6)),duration:Number(available.toFixed(6)),pitch,velocity:Number(velocity.toFixed(4))});};
    for(let b=0;b*bar<duration;b++){
      const from=b*bar,ending=from>=duration-bar*1.1,section=sections.find(s=>from<s.end)||sections.at(-1),energy=section.energy;
      const root=tonic+degree(ending?0:[0,5,3,4][Math.floor(b/2)%4]);
      for(const p of patterns){
        if(p.instrument==='kick'){for(const offset of afro?[0,1.5,2.75]:[0,beats/2])if(offset<beats)add(p,from+offset*beat,.27,36,.78*energy);}
        else if(p.instrument==='snare'){for(let n=1;n<beats;n+=2)add(p,from+n*beat,.18,38,.5*energy);}
        else if(p.instrument==='hat'){for(let n=0;n<beats*2;n++)if(!ending||n<beats)add(p,from+(n/2+(n%2?swing:0))*beat,.065,42,(n%2?.32:.46)*energy);}
        else if(p.instrument==='bass'){for(const offset of afro?[0,.75,1.75,2.5,3.5]:[0,beats/2])if(offset<beats)add(p,from+offset*beat,beat*(afro?.45:1.3),36+root,.7*energy);}
        else if(p.instrument==='pad'||ambient&&p.instrument==='piano'){for(const interval of [0,2,4])add(p,from,Math.min(bar*.9,duration-from),48+tonic+degree((ending?0:[0,5,3,4][Math.floor(b/2)%4])+interval),.32*energy);}
        else{for(let n=0;n<beats*2;n++){if(rng()>(afro?.76:.6)&&!ending)continue;const step=ending?0:[0,2,4,2,6,4,2,1][(n+b)%8],pitch=60+tonic+degree(step);add(p,from+(n/2+(n%2?swing:0))*beat,beat*(afro?.32:.65),Math.min(108,pitch),(.38+rng()*.22)*energy);}}
      }
    }
    // A tonic cadence and an actual short envelope produce a musical ending at the requested frame.
    for(const p of patterns)if(['piano','pluck','pad','bass'].includes(p.instrument)){p.notes=p.notes.filter(n=>n.start<duration-beat*1.5);add(p,Math.max(0,duration-beat*1.5),beat*1.45,(p.instrument==='bass'?36:60)+tonic,.42);}
    return {schema:BLUEPRINT,id:'song-'+hash(seed+duration+bpm+key+genre).toString(16),title:String(options.title||genre+' arrangement').slice(0,100),duration,bpm,key,scaleMode,timeSignature,seed,sections,patterns:patterns.map(validatePattern),provenance:{engine:'zorifi-native-procedural-v1',originalSynthesis:true,cloudModel:false,voice:false}};
  }
  function drumGrid(source,{steps=16,bar=0,pitch}={}){
    const p=validatePattern(source),defaultPitch={kick:36,snare:38,hat:42}[p.instrument];
    assert(defaultPitch!==undefined,'Choose a native kick, snare or hat pattern for drum sequencing.');
    assert([16,32,64].includes(steps),'Choose a 16, 32 or 64-step drum grid.');
    const meter=String(p.timeSignature||'4/4').match(/^([1-9]\d?)\/(1|2|4|8|16|32|64|128)$/);
    assert(meter&&Number(meter[1])<=32,'This source meter is not supported by the drum grid.');
    pitch=pitch??defaultPitch;assert(Number.isInteger(pitch)&&pitch>=0&&pitch<=127,'Use a MIDI pitch 0–127.');
    const barDuration=60/p.bpm*Number(meter[1])*4/Number(meter[2]),totalBars=Math.ceil(p.duration/barDuration),stepDuration=barDuration/steps;
    assert(Number.isInteger(bar)&&bar>=0&&bar<totalBars,'Choose a source bar inside this pattern.');
    const start=bar*barDuration,cells=Array.from({length:steps},(_,index)=>{
      const at=Number((start+index*stepDuration).toFixed(6)),notes=p.notes.filter(n=>!n.drumStep&&n.pitch===pitch&&Math.abs(n.start-at)<=.000001),ids=new Set(notes.map(n=>n.id)),hits=p.notes.filter(n=>ids.has(n.id)||ids.has(n.drumStep?.anchorId)),styles=notes.map(n=>hits.find(hit=>hit.drumStep?.anchorId===n.id)?.drumStep.articulation||'single');
      return {index,start:at,available:at+.005<=p.duration+.000001,noteIds:[...ids],hitIds:hits.map(n=>n.id),enabled:notes.length>0,velocity:hits.length?Math.max(...hits.map(n=>n.velocity)):0,articulation:styles.every(style=>style===styles[0])?(styles[0]||'single'):'mixed',hits:Math.max(1,...notes.map(n=>1+hits.filter(hit=>hit.drumStep?.anchorId===n.id).length))};
    });
    return {steps,bar,pitch,timeSignature:p.timeSignature||'4/4',barDuration,stepDuration,totalBars,start,end:Math.min(p.duration,start+barDuration),cells};
  }
  // Pointer and keyboard editors use source seconds, never timeline seconds.
  // This geometry is transient; actual notes remain in the existing pattern.
  function pianoRollGrid(source,{bar=0,bars=1,beats=.25,minPitch=48}={}){
    const p=validatePattern(source),meter=String(p.timeSignature||'4/4').match(/^([1-9]\d?)\/(1|2|4|8|16|32|64|128)$/);
    assert(meter&&Number(meter[1])<=32,'This source meter is not supported by the piano roll.');
    assert([.125,.25,.5,1].includes(beats),'Choose a 1/32, 1/16, 1/8 or quarter-note grid.');
    assert([1,2,4].includes(bars),'Show one, two or four source bars.');
    assert(Number.isInteger(minPitch)&&minPitch>=0&&minPitch<=104,'Choose a lowest visible MIDI pitch from 0 to 104.');
    const barDuration=60/p.bpm*Number(meter[1])*4/Number(meter[2]),totalBars=Math.ceil(p.duration/barDuration),step=60/p.bpm*beats;
    assert(Number.isInteger(bar)&&bar>=0&&bar<totalBars,'Choose a source bar inside this pattern.');
    const start=bar*barDuration,span=Math.min(barDuration*bars,p.duration-start),end=start+span,visible=p.notes.filter(n=>n.start<end&&n.start+n.duration>start&&n.pitch>=minPitch&&n.pitch<minPitch+24);
    return {bar,bars,beats,minPitch,maxPitch:minPitch+23,rows:24,start,end,span,step,barDuration,totalBars,duration:p.duration,notes:visible.slice(0,512),visibleCount:visible.length,truncated:visible.length>512};
  }
  function pianoRollEdit(source,{mode='add',noteId,time,pitch,duration,velocity=.7,id}={}){
    const p=validatePattern(source);assert(!p.locked,'Unlock this composition pattern before changing notes.');
    assert(['add','move','resize'].includes(mode),'Choose add, move or resize for the piano roll.');
    assert(finite(time)&&finite(pitch)&&finite(duration),'Piano-roll coordinates must be finite.');
    assert(Number.isInteger(pitch)&&pitch>=0&&pitch<=127,'Use a MIDI pitch 0–127.');
    const boundedDuration=Math.max(.005,Math.min(p.duration,duration)),start=Math.max(0,Math.min(p.duration-boundedDuration,time));
    if(mode==='add'){assert(typeof id==='string'&&id.length>0&&id.length<=100&&!p.notes.some(n=>n.id===id),'Use an available piano-roll note ID.');assert(finite(velocity)&&velocity>=0&&velocity<=1,'Use a note velocity from 0 to 1.');return {operation:'add',note:{id,start,duration:boundedDuration,pitch:lockedPitch(p,pitch),velocity}};}
    const note=p.notes.find(n=>n.id===noteId);assert(note,'Choose an existing piano-roll note.');
    if(mode==='move')return {operation:'update',id:note.id,changes:{start,pitch:pitch===note.pitch?pitch:lockedPitch(p,pitch)}};
    return {operation:'update',id:note.id,changes:{duration:Math.max(.005,Math.min(p.duration-note.start,duration))}};
  }
  // Humanization writes actual source notes through the existing edit path.
  // Each articulation family shares one timing offset and relative velocity
  // gain. Stable ID-derived fractions are independent of array/selection order.
  // Source edges and full velocities truncate the feasible range; this is not
  // an unbiased noise or perceptual-quality claim. Reapplying is a new edit.
  function humanizeNotes(pattern,edit){
    assert(Object.keys(edit).every(key=>['operation','timingMs','velocity','seed','noteIds'].includes(key)),'Use only timingMs, relative velocity, seed and optional noteIds for humanization.');
    assert(finite(edit.timingMs)&&edit.timingMs>=0&&edit.timingMs<=30,'Humanize timing must be 0–30 milliseconds.');
    assert(finite(edit.velocity)&&edit.velocity>=0&&edit.velocity<=.2,'Humanize relative velocity must be 0–0.2 (0–20 percent).');
    assert(typeof edit.seed==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(edit.seed),'Use a humanize seed of 1–80 letters, numbers, underscores or hyphens.');
    const allIds=new Set(pattern.notes.map(note=>note.id)),wanted=edit.noteIds===undefined?allIds:new Set(Array.isArray(edit.noteIds)?edit.noteIds:[]);
    assert(edit.noteIds===undefined||Array.isArray(edit.noteIds)&&edit.noteIds.length>0&&edit.noteIds.length<=30000&&wanted.size===edit.noteIds.length&&edit.noteIds.every(value=>typeof value==='string'&&allIds.has(value)),'Choose existing unique source note IDs to humanize.');
    assert(wanted.size>0,'Add or select source notes before humanizing.');
    const families=new Map(pattern.notes.filter(note=>!note.drumStep).map(note=>[note.id,[note]]));
    for(const note of pattern.notes)if(note.drumStep)families.get(note.drumStep.anchorId).push(note);
    const groups=[...families.values()].filter(group=>group.some(note=>wanted.has(note.id)));
    assert(groups.every(group=>group.every(note=>wanted.has(note.id))),'Select the complete drum articulation family, including its anchor and every flam or roll hit, before humanizing.');
    const fraction=(anchor,channel)=>(hash(JSON.stringify([edit.seed,anchor,channel]))+.5)/4294967296;
    let changed=false;
    for(const group of groups){
      const anchor=group[0].id,window=edit.timingMs/1000,low=Math.max(-window,-Math.min(...group.map(note=>note.start))),high=Math.min(window,pattern.duration-Math.max(...group.map(note=>note.start+note.duration)));
      assert(!window||low<=high,'The selected humanize timing cannot fit this complete family inside its source duration.');
      const delta=window?low+(high-low)*fraction(anchor,'timing'):0,maxVelocity=Math.max(...group.map(note=>note.velocity)),gainLow=1-edit.velocity,gainHigh=maxVelocity?Math.min(1+edit.velocity,1/maxVelocity):1+edit.velocity,gain=edit.velocity?gainLow+(gainHigh-gainLow)*fraction(anchor,'velocity'):1;
      for(const note of group){const start=note.start+delta,velocity=note.velocity*gain;changed=changed||start!==note.start||velocity!==note.velocity;note.start=start;note.velocity=velocity;}
    }
    assert(changed,'Humanization would not change these notes. No edit was applied.');
  }
  const SWING_LIMITS=Object.freeze({beats:Object.freeze([.25,.5]),percentMin:50,percentMax:75,toleranceSeconds:.000001});
  // Absolute offbeat placement on a source-BPM pair grid. A selected source
  // must already have pair onsets and one regular offbeat ratio. This refuses
  // expressive/irregular timing instead of silently quantizing it. One-us
  // intervals account for native six-decimal source starts, not human timing.
  // No hidden baseline or per-note metadata is stored; reapplying is a no-op.
  function swingNotes(pattern,edit){
    assert(Object.keys(edit).every(key=>['operation','beats','percent','noteIds'].includes(key)),'Use only beats, percent and optional noteIds for native swing.');
    assert(SWING_LIMITS.beats.includes(edit.beats),'Choose an eighth-note (0.5 beats) or sixteenth-note (0.25 beats) swing grid.');
    assert(finite(edit.percent)&&edit.percent>=SWING_LIMITS.percentMin&&edit.percent<=SWING_LIMITS.percentMax,'Native swing must be 50–75 percent; 50 percent is straight.');
    const allIds=new Set(pattern.notes.map(note=>note.id)),wanted=edit.noteIds===undefined?allIds:new Set(Array.isArray(edit.noteIds)?edit.noteIds:[]);
    assert(edit.noteIds===undefined||Array.isArray(edit.noteIds)&&edit.noteIds.length>0&&edit.noteIds.length<=30000&&wanted.size===edit.noteIds.length&&edit.noteIds.every(value=>typeof value==='string'&&allIds.has(value)),'Choose existing unique source note IDs for swing.');
    assert(wanted.size>0,'Add or select source notes before setting swing.');
    const families=new Map(pattern.notes.filter(note=>!note.drumStep).map(note=>[note.id,[note]]));
    for(const note of pattern.notes)if(note.drumStep)families.get(note.drumStep.anchorId).push(note);
    const groups=[...families.values()].filter(group=>group.some(note=>wanted.has(note.id)));
    assert(groups.every(group=>group.every(note=>wanted.has(note.id))),'Select the complete drum articulation family, including its anchor and every flam or roll hit, before setting swing.');
    const period=60/pattern.bpm*edit.beats*2,tolerance=SWING_LIMITS.toleranceSeconds,moves=[];
    let commonLow=period*.5,commonHigh=period*.75,offbeats=0;
    for(const group of groups){
      const anchor=group[0],nearest=Math.round(anchor.start/period)*period;
      if(Math.abs(anchor.start-nearest)<=tolerance)continue;
      const origin=Math.floor(anchor.start/period)*period,phase=anchor.start-origin;
      commonLow=Math.max(commonLow,phase-tolerance);commonHigh=Math.min(commonHigh,phase+tolerance);
      assert(commonLow<=commonHigh+1e-12,'Swing needs regular grid-aligned notes with one current offbeat ratio. Select regular notes, or explicitly Quantize before setting swing.');
      offbeats++;const requested=origin+period*edit.percent/100,delta=Math.abs(requested-anchor.start)<=tolerance?0:requested-anchor.start;
      assert(group.every(note=>note.start+delta>=0&&note.start+delta+note.duration<=pattern.duration+1e-12),'The complete swung note or drum family would exceed its source duration. Shorten or select a different source note first.');
      if(delta)moves.push({group,delta});
    }
    assert(offbeats&&moves.length,'These source notes already have the requested swing, or contain no offbeats. No edit was applied.');
    for(const {group,delta}of moves)for(const note of group)note.start+=delta;
  }
  function editPattern(source,edit){
    const p=validatePattern(source);assert(edit&&typeof edit.operation==='string','Choose a native note operation.');
    if(edit.operation==='lock'){assert(typeof edit.value==='boolean','Lock must be true or false.');p.locked=edit.value;return p;}
    assert(!p.locked,'Unlock this composition pattern before changing notes.');
    if(edit.operation==='scaleLock'){
      assert(Object.keys(edit).every(key=>['operation','enabled','key','scaleMode'].includes(key))&&typeof edit.enabled==='boolean','Choose a supported scale lock and whether it is enabled.');
      const lock={enabled:edit.enabled,key:edit.key??p.scaleLock?.key??(NOTES.includes(p.key)?p.key:'C'),scaleMode:edit.scaleMode??p.scaleLock?.scaleMode??(Object.hasOwn(SCALES,p.scaleMode)?p.scaleMode:'major')};
      assert(NOTES.includes(lock.key)&&Object.hasOwn(SCALES,lock.scaleMode),'Choose a supported key and scale for the lock.');
      assert(!lock.enabled||pitched(p),'Choose a pitched instrument before enabling scale lock.');
      assert(!p.scaleLock||p.scaleLock.enabled!==lock.enabled||p.scaleLock.key!==lock.key||p.scaleLock.scaleMode!==lock.scaleMode,'The scale lock already has these settings. No edit was applied.');p.scaleLock=lock;
    }
    else if(edit.operation==='envelope'){
      assert(Object.keys(edit).length===2&&Object.keys(edit).every(key=>['operation','envelope'].includes(key)),'Use a supported native envelope edit.');
      if(edit.envelope===null){assert(p.envelope!==undefined,'This pattern already uses its original instrument envelope. No edit was applied.');delete p.envelope;}
      else{const envelope=validateEnvelope(edit.envelope);assert(!p.envelope||['attack','decay','sustain','release'].some(key=>p.envelope[key]!==envelope[key]),'The envelope already has these settings. No edit was applied.');p.envelope=clone(envelope);}
    }
    else if(edit.operation==='amplitudeLfo'){
      assert(Object.keys(edit).length===2&&Object.keys(edit).every(key=>['operation','amplitudeLfo'].includes(key)),'Use a supported native amplitude LFO edit.');
      if(edit.amplitudeLfo===null){assert(p.amplitudeLfo!==undefined,'This pattern already has no amplitude LFO. No edit was applied.');delete p.amplitudeLfo;}
      else{const lfo=validateAmplitudeLfo(edit.amplitudeLfo);assert(!p.amplitudeLfo||['waveform','clock','rate','depth','phase'].some(key=>p.amplitudeLfo[key]!==lfo[key]),'Amplitude LFO already has these settings. No edit was applied.');p.amplitudeLfo=clone(lfo);}
    }
    else if(edit.operation==='pitchVibrato'){
      assert(Object.keys(edit).length===2&&Object.keys(edit).every(key=>['operation','pitchVibrato'].includes(key)),'Use a supported native pitch vibrato edit.');
      if(edit.pitchVibrato===null){assert(p.pitchVibrato!==undefined,'This pattern already has no pitch vibrato. No edit was applied.');delete p.pitchVibrato;}
      else{assert(pitched(p),'Pitch vibrato requires bass, piano, pluck or pad.');const vibrato=validatePitchVibrato(edit.pitchVibrato);assert(!p.pitchVibrato||['clock','rate','depthCents','phase'].some(key=>p.pitchVibrato[key]!==vibrato[key]),'Pitch vibrato already has these settings. No edit was applied.');p.pitchVibrato=clone(vibrato);}
    }
    else if(edit.operation==='toneFilter'){
      assert(Object.keys(edit).length===2&&Object.keys(edit).every(key=>['operation','toneFilter'].includes(key)),'Use a supported native tone filter edit.');
      if(edit.toneFilter===null){assert(p.toneFilter!==undefined,'This pattern already has no tone filter. No edit was applied.');assert(!p.filterLfo,'Remove the filter LFO before removing its tone filter.');delete p.toneFilter;}
      else{const filter=validateToneFilter(edit.toneFilter);assert(!p.toneFilter||['type','cutoffHz','q'].some(key=>p.toneFilter[key]!==filter[key]),'Tone filter already has these settings. No edit was applied.');p.toneFilter=clone(filter);}
    }
    else if(edit.operation==='filterLfo'){
      assert(Object.keys(edit).length===2&&Object.keys(edit).every(key=>['operation','filterLfo'].includes(key)),'Use a supported native filter LFO edit.');
      if(edit.filterLfo===null){assert(p.filterLfo!==undefined,'This pattern already has no filter LFO. No edit was applied.');delete p.filterLfo;}
      else{const lfo=validateFilterLfo(edit.filterLfo,p.toneFilter);assert(!p.filterLfo||['waveform','clock','rate','depthOctaves','phase'].some(key=>p.filterLfo[key]!==lfo[key]),'Filter LFO already has these settings. No edit was applied.');p.filterLfo=clone(lfo);}
    }
    else if(edit.operation==='instrument'){assert(INSTRUMENTS.includes(edit.instrument),'Unknown native instrument.');p.instrument=edit.instrument;}
    else if(edit.operation==='chord'){
      assert(Object.keys(edit).every(key=>['operation','root','quality','inversion','start','duration','velocity','idPrefix'].includes(key)),'Unsupported chord property.');
      assert(!['kick','snare','hat'].includes(p.instrument),'Choose a pitched native instrument for chords.');
      assert(Number.isInteger(edit.root)&&edit.root>=0&&edit.root<=127,'Use a MIDI chord root from 0 to 127.');
      assert(Object.hasOwn(CHORDS,edit.quality),'Choose a supported chord quality.');
      const intervals=CHORDS[edit.quality],inversion=edit.inversion??0,velocity=edit.velocity??.7;
      assert(Number.isInteger(inversion)&&inversion>=0&&inversion<intervals.length,'Choose an inversion inside this chord.');
      assert(finite(edit.start)&&edit.start>=0&&finite(edit.duration)&&edit.duration>=.005&&edit.start+edit.duration<=p.duration+.000001,'Keep the chord inside the source pattern.');
      assert(finite(velocity)&&velocity>0&&velocity<=1,'Use a chord velocity greater than 0 and at most 1.');
      assert(typeof edit.idPrefix==='string'&&edit.idPrefix.length>0&&edit.idPrefix.length<=80,'Use an available chord note ID prefix.');
      const notes=intervals.map((interval,index)=>({id:edit.idPrefix+'-'+index,start:edit.start,duration:edit.duration,pitch:edit.root+interval+(index<inversion?12:0),velocity}));
      assert(notes.every(note=>note.pitch<=127&&!p.notes.some(existing=>existing.id===note.id)),'The chord exceeds MIDI pitch bounds or uses existing note IDs.');
      for(const note of notes)note.pitch=lockedPitch(p,note.pitch);p.notes.push(...notes.sort((a,b)=>a.pitch-b.pitch));
    }
    else if(edit.operation==='scale'){
      assert(Object.keys(edit).every(key=>['operation','key','scaleMode','noteIds'].includes(key)),'Unsupported scale-snap property.');
      assert(!['kick','snare','hat'].includes(p.instrument),'Choose a pitched native instrument for scale snapping.');
      assert(NOTES.includes(edit.key)&&Object.hasOwn(SCALES,edit.scaleMode),'Choose a supported key and scale.');
      const all=edit.noteIds===undefined,sourceIds=new Set(p.notes.map(note=>note.id)),ids=all?sourceIds:new Set(Array.isArray(edit.noteIds)?edit.noteIds:[]);
      assert(all||Array.isArray(edit.noteIds)&&edit.noteIds.length>0&&edit.noteIds.length<=30000&&ids.size===edit.noteIds.length&&edit.noteIds.every(value=>typeof value==='string'&&sourceIds.has(value)),'Choose existing unique source note IDs.');
      assert(ids.size>0,'Add or select source notes before snapping to a scale.');
      const tonic=NOTES.indexOf(edit.key),allowed=new Set(SCALES[edit.scaleMode].map(step=>(tonic+step)%12));let changes=0;
      for(const note of p.notes)if(ids.has(note.id)&&!allowed.has(note.pitch%12)){
        // Ascending distance and the lower candidate first make ties explicit,
        // deterministic and stable at the MIDI boundaries.
        const pitch=nearestScalePitch(note.pitch,edit.key,edit.scaleMode);
        detachDrumStep(p,note);note.pitch=pitch;changes++;
      }
      assert(changes>0||all&&(p.key!==edit.key||p.scaleMode!==edit.scaleMode),'These source notes are already in the requested scale. No edit was applied.');
      if(all){p.key=edit.key;p.scaleMode=edit.scaleMode;}
    }
    else if(edit.operation==='add'){const note=clone(edit.note);note.pitch=lockedPitch(p,note.pitch);p.notes.push(note);}
    else if(edit.operation==='update'){const note=p.notes.find(n=>n.id===edit.id);assert(note,'Choose an existing note.');assert(edit.changes&&Object.keys(edit.changes).every(k=>['start','duration','pitch','velocity'].includes(k)),'Unsupported note property.');const changes=clone(edit.changes);if(Object.hasOwn(changes,'pitch')&&changes.pitch!==note.pitch)changes.pitch=lockedPitch(p,changes.pitch);detachDrumStep(p,note);Object.assign(note,changes);}
    else if(edit.operation==='delete'){const note=p.notes.find(n=>n.id===edit.id);assert(note,'Choose an existing note.');detachDrumStep(p,note);p.notes=p.notes.filter(n=>n.id!==edit.id);}
    else if(edit.operation==='transpose'){assert(Number.isInteger(edit.semitones)&&Math.abs(edit.semitones)<=24,'Transpose within two octaves.');for(const note of p.notes)if(edit.semitones)note.pitch=lockedPitch(p,note.pitch+edit.semitones);}
    else if(edit.operation==='quantize'){assert([.125,.25,.5,1].includes(edit.beats),'Choose a 1/32, 1/16, 1/8 or quarter-note grid.');const step=60/p.bpm*edit.beats;for(const note of p.notes){delete note.drumStep;note.start=Math.min(p.duration-.005,Math.max(0,Math.round(note.start/step)*step));note.duration=Math.min(note.duration,p.duration-note.start);}}
    else if(edit.operation==='humanize')humanizeNotes(p,edit);
    else if(edit.operation==='swing')swingNotes(p,edit);
    else if(edit.operation==='step'){
      assert(Object.keys(edit).every(key=>['operation','steps','bar','pitch','index','enabled','velocity','articulation','hits'].includes(key)),'Unsupported drum step property.');
      const grid=drumGrid(p,edit);assert(Number.isInteger(edit.index)&&edit.index>=0&&edit.index<grid.steps,'Choose an existing drum step.');
      assert(typeof edit.enabled==='boolean','Choose whether this drum step is enabled.');
      const cell=grid.cells[edit.index],velocity=edit.velocity??.75;assert(cell.available,'This drum step lies outside the source pattern.');
      assert(finite(velocity)&&velocity>0&&velocity<=1,'Drum step velocity must be greater than 0 and at most 1.');
      const style=edit.articulation;assert(style===undefined||['single','flam','roll'].includes(style),'Choose a single hit, flam or roll.');
      assert(edit.hits===undefined||style!==undefined,'Choose an articulation before setting its hit count.');
      const hits=edit.hits??(style==='flam'?2:style==='roll'?4:1);assert(Number.isInteger(hits)&&(style==='roll'?[2,3,4,6,8].includes(hits):hits===(style==='flam'?2:1)),'Use 2 hits for a flam or 2, 3, 4, 6 or 8 hits for a roll.');
      const matches=new Set(cell.noteIds),owned=new Set(cell.hitIds);
      if(!edit.enabled)p.notes=p.notes.filter(n=>!owned.has(n.id));
      else{
        if(!matches.size){let noteId='step-'+grid.bar+'-'+grid.steps+'-'+grid.pitch+'-'+edit.index;while(p.notes.some(n=>n.id===noteId))noteId+='x';assert(noteId.length<=100,'The drum step needs an available note ID.');matches.add(noteId);p.notes.push({id:noteId,start:cell.start,duration:Math.max(.005,Math.min(grid.stepDuration*.8,p.duration-cell.start)),pitch:grid.pitch,velocity});}
        if(style!==undefined)p.notes=p.notes.filter(n=>!matches.has(n.drumStep?.anchorId));
        const anchors=p.notes.filter(n=>matches.has(n.id));
        for(const anchor of anchors){
          if(style!==undefined&&style!=='single'){
            const interval=style==='flam'?Math.min(.03,grid.stepDuration*.25):grid.stepDuration/hits;
            for(let hit=1;hit<hits;hit++){
              const at=Number((anchor.start+interval*hit).toFixed(6));assert(at+.005<=Math.min(p.duration,grid.start+grid.barDuration)+.000001,'This source step has too little room for the requested articulation.');
              let noteId='step-hit-'+hash(anchor.id+':'+style+':'+hit).toString(16);while(p.notes.some(n=>n.id===noteId))noteId+='x';assert(noteId.length<=100,'The drum articulation needs an available note ID.');
              p.notes.push({id:noteId,start:at,duration:Math.max(.005,Math.min(anchor.duration,style==='roll'?interval*.8:anchor.duration,p.duration-at)),pitch:anchor.pitch,velocity,drumStep:{anchorId:anchor.id,articulation:style}});
            }
          }
          const children=p.notes.filter(n=>n.drumStep?.anchorId===anchor.id),flam=children[0]?.drumStep.articulation==='flam';anchor.velocity=flam?Number((velocity*.65).toFixed(6)):velocity;for(const child of children)child.velocity=velocity;
        }
      }
    }
    else throw new Error('Unsupported native note operation.');
    p.revision=(p.revision||1)+1;return validatePattern(p);
  }
  // Editing an individual source note makes its group independent; subsequent
  // step changes must never remove notes the user has edited separately.
  function detachDrumStep(pattern,note){const anchorId=note.drumStep?.anchorId||note.id;for(const hit of pattern.notes)if(hit.drumStep?.anchorId===anchorId)delete hit.drumStep;}
  function renderWav(source,{sampleRate=48000}={}){
    const p=validatePattern(source);assert([22050,44100,48000].includes(sampleRate),'Unsupported synthesis sample rate.');
    const length=Math.round(p.duration*sampleRate),samples=new Float32Array(length),tau=Math.PI*2,vibrato=p.pitchVibrato?.depthCents>0?vibratoKernel(p.pitchVibrato,p.bpm):null;
    for(const note of p.notes){
      const from=Math.round(note.start*sampleRate),count=Math.min(length-from,Math.round(note.duration*sampleRate)),frequency=440*2**((note.pitch-69)/12),rng=random(p.seed+':'+note.id),attack=p.instrument==='pad'?.08:.003,release=Math.min(p.instrument==='pad'?.18:.055,note.duration*.4),customEnvelope=p.envelope?noteEnvelope(p.envelope,(count-1)/sampleRate):null,pitchPhase=vibrato?vibratoNote(vibrato,from/sampleRate):null;
      for(let i=0;i<count;i++){
        const t=i/sampleRate,end=(count-i)/sampleRate,envelope=customEnvelope?envelopeLevel(customEnvelope,t,(count-1)/sampleRate):Math.min(1,t/attack,end/release),phase=pitchPhase?tau*frequency*vibratoTime(pitchPhase,t):tau*frequency*t;let wave;
        if(p.instrument==='kick')wave=Math.sin(tau*(47*t+90*.024*(1-Math.exp(-t/.024))))*Math.exp(-t*17);
        else if(p.instrument==='snare')wave=((rng()*2-1)*.8+Math.sin(tau*180*t)*.2)*Math.exp(-t*25);
        else if(p.instrument==='hat')wave=(rng()*2-1)*Math.exp(-t*65)*.45;
        else if(p.instrument==='bass')wave=(Math.sin(phase)+Math.sin(phase*2)*.18)*Math.exp(-t*1.8);
        else if(p.instrument==='piano')wave=(Math.sin(phase)+Math.sin(phase*2)*.35+Math.sin(phase*3)*.12)*Math.exp(-t*2.8);
        else if(p.instrument==='pluck')wave=(Math.sin(phase)+Math.sin(phase*2)*.25)*Math.exp(-t*7);
        else wave=(Math.sin(phase)+Math.sin(phase*1.003)*.3+Math.sin(phase*2)*.15)*.7;
        samples[from+i]+=wave*envelope*note.velocity*.38;
      }
    }
    const bytes=new ArrayBuffer(44+length*2),view=new DataView(bytes),ascii=(at,s)=>{for(let n=0;n<s.length;n++)view.setUint8(at+n,s.charCodeAt(n));};
    ascii(0,'RIFF');view.setUint32(4,36+length*2,true);ascii(8,'WAVE');ascii(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);ascii(36,'data');view.setUint32(40,length*2,true);
    // Modulated filters use the trapezoidal state-variable topology, solving
    // the implicit integrator loop per sample rather than interpolating direct-
    // form coefficients. Primary derivation: Andrew Simper/Cytomic (2013/2016),
    // https://cytomic.com/files/dsp/SvfLinearTrapOptimised2.pdf . Absent/depth0
    // retains the existing RBJ path exactly. One constant-size continuous state
    // spans the source; at most the existing600s*48000=28.8M output frames are
    // processed, with no extra voices, source tail or duration-sized table.
    const modulation=p.filterLfo?.depthOctaves>0?p.filterLfo:null,frequency=modulation?(modulation.clock==='beats'?p.bpm/(60*modulation.rate):modulation.rate):0,damping=modulation?1/p.toneFilter.q:0;
    const peaks=Array(480).fill(0),step=Math.max(1,Math.ceil(length/peaks.length)),filter=p.toneFilter&&!modulation?toneFilterKernel(p.toneFilter,sampleRate):null;let peak=0,sum=0,z1=0,z2=0,ic1=0,ic2=0;
    for(let i=0;i<length;i++){
      let input=samples[i];
      if(modulation){
        if(input===0&&Math.abs(ic1)+Math.abs(ic2)<1e-100){ic1=0;ic2=0;}
        else{const cycle=(i/sampleRate*frequency+modulation.phase/360)%1,amount=modulation.waveform==='triangle'?1-Math.abs(cycle*2-1):.5-.5*Math.cos(Math.PI*2*cycle),cutoff=p.toneFilter.cutoffHz*2**(-modulation.depthOctaves*amount),g=Math.tan(Math.PI*cutoff/sampleRate),a1=1/(1+g*(g+damping)),a2=g*a1,a3=g*a2,v3=input-ic2,v1=a1*ic1+a2*v3,v2=ic2+a2*ic1+a3*v3;ic1=2*v1-ic1;ic2=2*v2-ic2;input=p.toneFilter.type==='lowpass'?v2:input-damping*v1-v2;assert(Number.isFinite(input)&&Number.isFinite(ic1)&&Number.isFinite(ic2),'Native filter modulation produced a nonfinite state. No source was generated.');}
      }else if(filter){if(input===0&&Math.abs(z1)+Math.abs(z2)<1e-100){z1=0;z2=0;}else{const output=filter.b0*input+z1;z1=filter.b1*input-filter.a1*output+z2;z2=filter.b2*input-filter.a2*output;input=output;}}
      const tail=Math.min(1,(length-1-i)/(sampleRate*.025)),value=p.amplitudeLfo?Math.tanh(input)*amplitudeLfoGain(p.amplitudeLfo,i/sampleRate,p.bpm)*tail:Math.tanh(input)*tail;peak=Math.max(peak,Math.abs(value));sum+=value*value;peaks[Math.min(peaks.length-1,Math.floor(i/step))]=Math.max(peaks[Math.min(peaks.length-1,Math.floor(i/step))],Math.abs(value));view.setInt16(44+i*2,Math.round(value*32767),true);
    }
    return {bytes,duration:length/sampleRate,sampleRate,channels:1,frames:length,peaks,peak,rms:Math.sqrt(sum/length)};
  }
  function vlq(number){const output=[number&127];while(number>>=7)output.unshift((number&127)|128);return output;}
  function parseMidi(input){
    const bytes=input instanceof Uint8Array?input:new Uint8Array(input);assert(bytes.byteLength>=14&&bytes.byteLength<=2_000_000,'Import a MIDI file between14 bytes and2 MB.');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),label=at=>String.fromCharCode(...bytes.subarray(at,at+4));
    assert(label(0)==='MThd','This is not a Standard MIDI File.');const header=view.getUint32(4);assert(header>=6&&header<=1024&&8+header<=bytes.length,'Invalid MIDI header.');
    const format=view.getUint16(8),trackCount=view.getUint16(10),ppq=view.getUint16(12);assert([0,1].includes(format),'Only MIDI format0 and1 are supported.');assert(trackCount>=1&&trackCount<=64&&(format!==0||trackCount===1),'Import at most64 MIDI tracks.');assert(ppq>0&&!(ppq&0x8000),'SMPTE MIDI timing is not supported; export with musical PPQ timing.');
    const tempos=[{tick:0,microseconds:500000,ordinal:-1}],signatures=[],raw=[],warnings=new Set();let offset=8+header,totalEvents=0,lastTick=0,ordinal=0,startedNotes=0;
    for(let track=0;track<trackCount;track++){
      assert(offset+8<=bytes.length&&label(offset)==='MTrk','Missing or truncated MIDI track.');const size=view.getUint32(offset+4),end=offset+8+size;offset+=8;assert(end<=bytes.length,'Truncated MIDI track data.');
      let at=offset,tick=0,running=null,name='Track '+(track+1),finished=false;const programs=Array(16).fill(0),active=new Map(),notes=[];
      const byte=()=>{assert(at<end,'Truncated MIDI event.');return bytes[at++];},variable=()=>{let value=0;for(let i=0;i<4;i++){const b=byte();value=value*128+(b&127);if(!(b&128))return value;}throw Error('Invalid MIDI variable-length quantity.');},data=()=>{const b=byte();assert(b<128,'Invalid MIDI event data byte.');return b;};
      while(at<end&&!finished){
        assert(++totalEvents<=120000,'MIDI event count exceeds the safe import limit.');tick+=variable();assert(Number.isSafeInteger(tick)&&tick<=100_000_000,'MIDI timeline exceeds the safe import range.');lastTick=Math.max(lastTick,tick);let status=byte();if(status<128){assert(running!==null,'MIDI running status has no preceding channel event.');at--;status=running;}else if(status<240)running=status;else running=null;
        if(status===255){const type=byte(),length=variable();assert(at+length<=end,'Truncated MIDI metadata.');const value=bytes.subarray(at,at+length);at+=length;
          if(type===47){assert(length===0,'Invalid MIDI end-of-track event.');finished=true;}
          else if(type===81){assert(length===3&&tempos.length<1000,'Invalid or excessive MIDI tempo events.');const microseconds=value[0]*65536+value[1]*256+value[2];assert(microseconds>0,'MIDI tempo must be positive.');tempos.push({tick,microseconds,ordinal:ordinal++});}
          else if(type===88){assert(length===4&&value[0]>0&&value[1]<=6&&signatures.length<1000,'Invalid MIDI time signature.');signatures.push({tick,numerator:value[0],denominator:2**value[1]});}
          else if(type===3)name=new TextDecoder().decode(value).replace(/[\x00-\x1f]/g,' ').trim().slice(0,80)||name;
          else if(type===5)warnings.add('Lyrics remain in the MIDI source; native import creates instrument notes, not singing.');
          continue;
        }
        if(status===240||status===247){const length=variable();assert(at+length<=end,'Truncated MIDI SysEx event.');at+=length;warnings.add('SysEx and external instrument settings are not applied.');continue;}
        assert(status>=128&&status<=239,'Unsupported MIDI system event.');const kind=status>>4,channel=status&15,a=data(),b=kind===12||kind===13?0:data();
        if(kind===12){programs[channel]=a;continue;}
        if(kind===9&&b>0){assert(++startedNotes<=30000,'Import at most30,000 MIDI notes.');const key=channel+':'+a,queue=active.get(key)||[];queue.push({tick,pitch:a,velocity:b/127,program:programs[channel],channel,track,name});active.set(key,queue);}
        else if(kind===8||kind===9){const key=channel+':'+a,queue=active.get(key);assert(queue?.length,'MIDI note-off has no matching note-on.');const note=queue.shift();if(!queue.length)active.delete(key);assert(tick>note.tick,'Zero-length MIDI notes are not supported.');notes.push({...note,endTick:tick});}
        else warnings.add('Controllers, sustain, pressure and pitch bend are not applied; source notes and timing are retained.');
      }
      assert(finished&&at===end,'MIDI track is missing its end marker or contains trailing events.');assert(active.size===0,'MIDI contains held notes without note-off events. Close the notes before importing.');for(const note of notes)raw.push({...note,name});offset=end;
    }
    assert(offset===bytes.length,'Unexpected data follows the MIDI tracks.');assert(raw.length>0&&raw.length<=30000,'The MIDI file contains no supported notes or too many notes.');
    tempos.sort((a,b)=>a.tick-b.tick||a.ordinal-b.ordinal);const map=[];for(const t of tempos){if(map.at(-1)?.tick===t.tick)map[map.length-1]=t;else map.push(t);}let elapsed=0;for(let i=0;i<map.length;i++){if(i)elapsed+=(map[i].tick-map[i-1].tick)*map[i-1].microseconds/ppq/1e6;map[i].seconds=elapsed;}
    const seconds=tick=>{let low=0,high=map.length-1;while(low<high){const mid=Math.ceil((low+high)/2);if(map[mid].tick<=tick)low=mid;else high=mid-1;}const t=map[low];return t.seconds+(tick-t.tick)*t.microseconds/ppq/1e6;},duration=seconds(lastTick),bpm=60_000_000/map[0].microseconds;
    assert(duration>=.05&&duration<=600,'Native MIDI import supports source timelines up to600 seconds.');assert(bpm>=40&&bpm<=200,'The initial MIDI tempo must be40-200 BPM; it is never silently clamped.');
    const groups=new Map();for(const note of raw){const instrument=note.channel===9?([35,36].includes(note.pitch)?'kick':[38,40].includes(note.pitch)?'snare':'hat'):note.program>=32&&note.program<=39?'bass':note.program>=88&&note.program<=95?'pad':note.program>=24&&note.program<=31?'pluck':'piano';
      const group=note.track+':'+note.channel+':'+note.program+':'+instrument;if(!groups.has(group))groups.set(group,{instrument,name:note.name,channel:note.channel,program:note.program,track:note.track,notes:[]});const start=seconds(note.tick),length=seconds(note.endTick)-start;assert(length>=.005,'Notes shorter than5 ms are not supported by native instruments.');groups.get(group).notes.push({id:'midi-note-'+groups.get(group).notes.length,start,duration:length,pitch:note.pitch,velocity:note.velocity});}
    assert(groups.size<=32,'MIDI import supports up to32 native instrument layers.');let fingerprint=2166136261;for(const b of bytes){fingerprint^=b;fingerprint=Math.imul(fingerprint,16777619);}const songId='midi-'+(fingerprint>>>0).toString(16),firstSignature=signatures.find(s=>s.tick===0),timeSignature=firstSignature?firstSignature.numerator+'/'+firstSignature.denominator:'4/4';
    warnings.add('GM programs use Zorifi synthetic instrument approximations; external sound libraries are not imported.');if(map.length>1)warnings.add('Tempo changes are preserved in note times; native quantization uses the initial tempo.');if(signatures.length>1||!['4/4','3/4','6/8'].includes(timeSignature))warnings.add('Source meters are retained in metadata; native composition controls support4/4,3/4 and6/8.');
    const patterns=[...groups.values()].map(g=>validatePattern({schema:SCHEMA,instrument:g.instrument,duration,bpm,key:'C',scaleMode:'minor',timeSignature,seed:songId+':'+g.track+':'+g.channel,locked:false,revision:1,midiSource:{track:g.track,name:g.name,channel:g.channel,program:g.program},notes:g.notes}));
    return{schema:BLUEPRINT,id:songId,title:'Imported MIDI arrangement',duration,bpm,key:'C',scaleMode:'minor',timeSignature,seed:songId,sections:[],patterns,warnings:[...warnings],midi:{format,ppq,trackCount,tempoMap:map.map(t=>({tick:t.tick,microseconds:t.microseconds,seconds:t.seconds})),timeSignatures:signatures},provenance:{engine:'zorifi-native-procedural-v1',originalSynthesis:true,cloudModel:false,importedMidi:true,rights:'User-selected MIDI; composition rights are not independently verified.'}};
  }
  function midiFile(sources){
    const patterns=sources.map(p=>validatePattern(p,{maxDuration:86400}));assert(patterns.length>0&&patterns.length<=32,'Export 1–32 native patterns.');
    assert(patterns.every(p=>p.bpm===patterns[0].bpm),'This MIDI export requires one shared tempo.');
    const tempo=Math.round(60000000/patterns[0].bpm),chunks=[],pushChunk=(name,bytes)=>{chunks.push(...[...name].map(c=>c.charCodeAt(0)),(bytes.length>>>24)&255,(bytes.length>>>16)&255,(bytes.length>>>8)&255,bytes.length&255);for(const byte of bytes)chunks.push(byte);};
    pushChunk('MThd',[0,1,0,patterns.length,1,224]);
    for(let index=0;index<patterns.length;index++){
      const p=patterns[index],drum=['kick','snare','hat'].includes(p.instrument),channel=drum?9:index%9,program={bass:33,piano:0,pluck:24,pad:89}[p.instrument]||0,ticks=seconds=>Math.round(seconds*p.bpm/60*480);
      const events=[];for(const n of p.notes){if(n.velocity===0)continue;events.push({at:ticks(n.start),off:false,bytes:[0x90|channel,n.pitch,Math.max(1,Math.round(n.velocity*127))]},{at:ticks(n.start+n.duration),off:true,bytes:[0x80|channel,n.pitch,0]});}
      events.sort((a,b)=>a.at-b.at||Number(b.off)-Number(a.off));const data=[0,255,81,3,(tempo>>>16)&255,(tempo>>>8)&255,tempo&255,0,0xC0|channel,program];let previous=0;
      for(const event of events){data.push(...vlq(event.at-previous),...event.bytes);previous=event.at;}data.push(...vlq(Math.max(0,ticks(p.duration)-previous)),255,47,0);pushChunk('MTrk',data);
    }
    return new Uint8Array(chunks);
  }
  function blueprintFromProject(project){
    const clips=(project.clips||[]).filter(c=>c.musicPattern?.schema===SCHEMA),metadata=project.creatorSettings?.nativeSong||{};
    // References and a portable snapshot derived from the real timeline; never a second mutable store.
    return {schema:BLUEPRINT,...clone(metadata),tracks:clips.map(c=>({clipId:c.id,assetId:c.mediaId,track:c.track,start:c.start,duration:c.duration,sourceStart:c.sourceStart||0,pattern:validatePattern(c.musicPattern)}))};
  }
  return {SCHEMA,BLUEPRINT,INSTRUMENTS,NOTES,SCALES,CHORDS,LFO_BEATS,SWING_LIMITS,compose,validatePattern,drumGrid,pianoRollGrid,pianoRollEdit,stepPitch,editPattern,renderWav,parseMidi,midiFile,blueprintFromProject};
});
