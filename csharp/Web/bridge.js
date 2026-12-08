// Device bindings for the C# client: pixel presentation, raw input, storage and Web Audio.
window.zm = (() => {
    let client, bind, audio, music, volume=0, manifest={}, left=false, nx=.5, ny=.5, pending=false;
    const buffers=new Map();
    const canvas=()=>document.getElementById('scene');
    function key(code,down){return client?.invokeMethodAsync('Key',code,down).catch(()=>{});}
    function pointer(){
        if(pending)return;
        pending=true;
        requestAnimationFrame(()=>{pending=false;client?.invokeMethodAsync('Pointer',nx,ny,left).catch(()=>{});});
    }
    function attach(ref){
        bind?.abort();client=ref;bind=new AbortController();
        const on=(object,type,fn)=>object.addEventListener(type,fn,{signal:bind.signal,passive:false});
        for(const type of ['keydown','keyup'])on(window,type,e=>{
            if(!canvas() || (e.target.closest?.('input,select,textarea') && e.code!=='Escape'))return;
            if(['Tab','Space','Enter','F9','Escape'].includes(e.code))e.preventDefault();
            if(!e.repeat)key(e.code,type==='keydown');
        });
        on(window,'blur',()=>{left=false;key('Blur',true);});
        on(window,'pointermove',e=>{
            if(e.target!==canvas())return;
            const r=e.target.getBoundingClientRect();nx=(e.clientX-r.left)/r.width;ny=(e.clientY-r.top)/r.height;
            const ret=document.getElementById('reticle');ret.style.left=nx*100+'%';ret.style.top=ny*100+'%';pointer();
        });
        on(window,'pointerdown',e=>{if(e.target!==canvas())return;if(e.button===0){left=true;pointer();}if(e.button===2)key('RightMouse',true);});
        on(window,'pointerup',()=>{if(left){left=false;pointer();}});
        on(window,'contextmenu',e=>{if(e.target===canvas())e.preventDefault();});
        on(window,'wheel',e=>{if(e.target!==canvas())return;e.preventDefault();key(e.deltaY<0?'WheelUp':'WheelDown',true);});
        return localStorage.getItem('zm.csharp.settings');
    }
    async function initAudio(v,m){
        volume=v;
        audio??=new AudioContext();await audio.resume().catch(()=>{});
        const pack=await fetch('/assets/cs2-sounds/manifest.json');
        if(pack.ok)manifest=await pack.json();
        if(m>0){const tracks=await(await fetch('/music')).json();if(tracks.length){music??=new Audio('/assets/hm-music/'+encodeURIComponent(tracks[0]));music.loop=true;music.volume=m;await music.play().catch(()=>{});}}
        else music?.pause();
    }
    async function sound(e){
        if(!audio||volume===0 || !['weapon_fire','footstep','reload_start','grenade_bounce','he_explode','c4_beep','c4_plant','glass_break','flash_blind','execution_finish'].includes(e.type))return;
        const id=e.sound || (e.type==='weapon_fire'?e.weapon:e.type==='footstep'?'step_'+e.surface:e.type);
        let source,now=audio.currentTime;
        if(manifest[id]){
            if(!buffers.has(id))buffers.set(id,fetch('/assets/cs2-sounds/'+manifest[id].file).then(r=>r.arrayBuffer()).then(b=>audio.decodeAudioData(b)).catch(()=>null));
            const b=await buffers.get(id);if(b){source=audio.createBufferSource();source.buffer=b;}
        }
        const filter=audio.createBiquadFilter();filter.frequency.value=e.blocked?1000:12000;
        const pan=audio.createStereoPanner();pan.pan.value=e.pan;
        const gain=audio.createGain();gain.gain.value=(e.type==='footstep'?.14:.45)*volume*e.gain;
        filter.connect(pan).connect(gain).connect(audio.destination);
        const tone=!source;
        if(tone){source=audio.createOscillator();let f=e.type==='c4_beep'?890:e.type==='flash_blind'?1800:e.type==='weapon_fire'?150:70;
            source.type=e.type==='weapon_fire'?'sawtooth':'sine';source.frequency.setValueAtTime(f,now);source.frequency.exponentialRampToValueAtTime(Math.max(28,f*.45),now+.07);
            gain.gain.exponentialRampToValueAtTime(.0001,now+.09);}
        source.connect(filter);source.onended=()=>{source.disconnect();filter.disconnect();pan.disconnect();gain.disconnect();};source.start();
        if(tone)source.stop(now+.1);
    }
    async function paint(bytes,events){
        const c=canvas();if(!c)return;
        const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));c.getContext('2d',{alpha:false}).drawImage(image,0,0);image.close();
        for(const e of events)sound(e).catch(()=>{});
    }
    return {attach,paint,audio:initAudio,detach(){bind?.abort();client=null;music?.pause();},
        save:data=>localStorage.setItem('zm.csharp.settings',data),getMap:id=>localStorage.getItem('zm.map.'+id),
        setMap:(id,data)=>localStorage.setItem('zm.map.'+id,data),download(name,data){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}};
})();
