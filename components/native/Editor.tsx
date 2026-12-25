"use client"
import {Batch} from './Batch'
import {useEffect,useRef,useState} from 'react'
import {PrimaryAction} from '../Layout'
import {type Cut,type Scene,type Media,draw,load,locate,lengthOf,runFilm,type FilmError} from './film'
const blank:Cut={scenes:[],media:[],music:'',narration:'',bed:.25,speech:1,brand:'',ink:'#ffffff',ground:'#073d47'}
const key='faceless-cut'
export default function Editor({u}:{u:Record<string,string>}){
 const [script,setScript]=useState(''),[cut,set]=useState(blank),[ratio,ratioSet]=useState('9:16'),[size,sizeSet]=useState(720),[time,seek]=useState(0),[mode,state]=useState('idle'),[error,warn]=useState(''),[drag,hover]=useState(false),[movie,save]=useState<{url:string;ext:string}|null>(null),[sample,setSample]=useState(false)
 const canvas=useRef<HTMLCanvasElement>(null),sound=useRef<AudioContext|null>(null),cancel=useRef<(()=>void)|null>(null),pick=useRef<HTMLInputElement>(null),scriptBox=useRef<HTMLTextAreaElement>(null)
 const {scenes,media}=cut, ready=!!scenes.length, busy=mode==='working',playing=mode==='playing',total=lengthOf(cut),index=ready?locate(cut,time).index:0
 const [w,h]=ratio==='9:16'?[size,size*16/9]:ratio==='16:9'?[size*16/9,size]:[size,size]
 const audio=()=>sound.current??(sound.current=new AudioContext())
 useEffect(()=>{try{const value=localStorage.getItem(key);if(value){const project=JSON.parse(value);setScript(project.script);set(project.cut);ratioSet(project.ratio);sizeSet(project.size)}}catch{}return ()=>{cancel.current?.()}},[])
 useEffect(()=>{try{if(script||ready)localStorage.setItem(key,JSON.stringify({script,ratio,size,cut:{...cut,media:[]}}))}catch{}},[script,cut,ratio,size,ready])
 useEffect(()=>{if(!canvas.current||!ready||playing||busy)return; const paint=()=>{if(canvas.current)draw(canvas.current,cut,time)};paint();const video=media.find(m=>m.name===scenes[index].asset)?.video;video?.addEventListener('seeked',paint);return ()=>video?.removeEventListener('seeked',paint)},[cut,time,ready,playing,busy,media,index,scenes,size,ratio])
 useEffect(()=>()=>{if(movie)URL.revokeObjectURL(movie.url)},[movie])
 function stop(at=time){cancel.current?.();cancel.current=null;if(mode!=='loading')state('idle');seek(at)}
 function update(change:Partial<Cut>,at=time){setSample(false);const next={...cut,...change};stop(Math.min(lengthOf(next),at));warn('');save(null);set(next)}
 function patch(i:number,change:Partial<Scene>){update({scenes:scenes.map((s,j)=>j===i?{...s,...change}:s)},scenes.slice(0,i).reduce((n,s)=>n+s.seconds,0))}
 function move(i:number,d:number){const next=scenes.slice();next.splice(i+d,0,...next.splice(i,1));update({scenes:next},next.slice(0,i+d).reduce((n,s)=>n+s.seconds,0))}
 function split(source?:string){const text=source??script;if(!text.trim()){warn(u.errorNoScript);scriptBox.current?.focus();return}
 const visuals=media.filter(m=>m.image||m.video);update({scenes:text.trim().split(/\n\s*\n/).map((t,i)=>({text:t.trim(),seconds:Math.max(3,Math.ceil(t.trim().split(/\s+/).length/3)),asset:visuals[i%visuals.length]?.name||'',start:0,offset:0,fade:false,voice:''}))},0)}
 async function files(list:FileList){if(!list.length||busy||mode==='loading')return;stop();setSample(false);warn('');state('loading');const added:Media[]=[];let failed='';for(const f of Array.from(list)){try{added.push(await load(f,audio()))}catch{failed=u.errorDecode+' '+f.name}}
 save(null);state('idle');set(current=>{const all=[...current.media.filter(m=>!added.some(a=>a.name===m.name)),...added],visuals=added.filter(m=>m.image||m.video);let i=0
 return {...current,media:all,music:current.music||added.find(m=>m.audio&&!m.video)?.name||'',scenes:current.scenes.map(s=>s.asset||!visuals.length?s:{...s,asset:visuals[i++%visuals.length].name})}});warn(failed);if(pick.current)pick.current.value=''}
 function run(exporting=false){if(!canvas.current)return;stop();warn('');if(exporting)save(null);const ctx=audio();void ctx.resume();state(exporting?'working':'playing');const fail=(reason?:FilmError,cause?:unknown)=>{
  if(reason==='load'){
    // leave the working state first so the export button is pressable again;
    // the message is the reusable script-load string (check connection, retry
    // in place, edit kept) — never a smaller-output-size suggestion.
    state('error')
    warn(u.errorExportScript)
    // keep the project, the timeline and the chosen output size; do not navigate,
    // reload or reset anything — the visitor retries in place.
    if(cause)console.warn('[film] encoding script failed to load:',cause)
    return
  }
  if(reason==='unsupported'){state('error');warn(u.errorExportUnsupported);return}
  state('error');warn(u.errorExportFailed)
  if(reason==='run'&&cause)console.error('[film] export failed:',cause)
}
 try{cancel.current=runFilm(canvas.current,cut,ctx,exporting||time>=total?0:time,exporting,seek,(blob?:Blob)=>{if(exporting&&!blob?.size)return fail();state(blob?'result':'idle');if(blob)save({url:URL.createObjectURL(blob),ext:blob.type.includes('mp4')?'mp4':'webm'});seek(0)},fail)}catch{fail()}}
 const options=(visual=false)=>media.filter(m=>visual?(m.video||m.image):m.audio).map(m=><option key={m.url} value={m.name}>{m.name}</option>)
 return <section id="film" className="ss-tool" aria-label={u.previewLabel} data-capability="film" data-operation="script-to-video" data-state={busy?'working':mode==='error'?'error':movie?'result':'idle'} data-error={mode==='error'?'render_failed':undefined}>
 <div className={ready?'desk editing':'desk'}>
 <fieldset className="script" disabled={busy}>
 <div className="inline"><label htmlFor="script">{u.scriptLabel}</label>{!ready&&<button id="sample" data-shipsite-sample="" className="quiet" onClick={()=>{const sample=u.sampleScript;setScript(sample);warn('');split(sample);setSample(true)}}>{u.trySample}</button>}</div>
 <textarea id="script" data-tool-input="script" ref={scriptBox} value={script} placeholder={u.scriptPlaceholder} onChange={e=>{setScript(e.target.value);setSample(false);warn('')}}/>
 {!ready&&<small>{u.scriptHint}</small>}
 {ready&&<Batch cut={cut} apply={update} disabled={busy||playing||mode==="loading"}/>}
 {error===u.errorNoScript&&<p role="alert">{error}</p>}
 <div className={drag?'picker over':'picker'} onDragOver={e=>{e.preventDefault();hover(true)}} onDragLeave={()=>hover(false)} onDrop={e=>{e.preventDefault();hover(false);void files(e.dataTransfer.files)}}>
 <input hidden ref={pick} data-tool-input="media" id="media" aria-label={u.mediaLabel} type="file" multiple accept="image/*,video/*,audio/*" onChange={e=>e.target.files&&void files(e.target.files)}/>
 <button className={!ready&&!script.trim()&&!media.length?"ss-primary":undefined} disabled={mode==='loading'} onClick={()=>pick.current?.click()}>{mode==='loading'?u.loading:u.chooseFiles}</button><small>{u.mediaHint}</small></div>
 {error&&error!==u.errorNoScript&&mode!=='error'&&<p role="alert">{error}</p>}
 {media.length>0&&<div className="assets">{media.map(m=><div key={m.url} data-media className="inline">{m.name}<button aria-label={u.mediaRemove+' '+m.name} onClick={()=>{URL.revokeObjectURL(m.url);update({media:media.filter(a=>a!==m),music:cut.music===m.name?'':cut.music,narration:cut.narration===m.name?'':cut.narration,scenes:scenes.map(s=>({...s,asset:s.asset===m.name?'':s.asset,voice:s.voice===m.name?'':s.voice}))})}}>×</button></div>)}</div>}
 {!ready?<PrimaryAction data-tool-primary data-jtbd-action data-primary aria-disabled={!script.trim()} onClick={()=>split()}><span className="action-label" data-ready-label={u.splitReady}><span>{script.trim()?u.splitReady:u.splitNotReady}</span></span></PrimaryAction>:<button onClick={()=>split()}>{u.splitReady}</button>}
 </fieldset>
 {ready&&<><div className="monitor" data-tool-output>
 {sample&&<small data-sample="">{u.sampleTag}</small>}
 {cut.music&&media.some(m=>m.name===cut.music)&&<small data-media>{u.assignMusic}: {cut.music}</small>}<canvas ref={canvas} width={w} height={h} aria-label={u.previewLabel}/>
 <div className="inline"><output>{time.toFixed(1)} / {total} s</output><input type="range" min="0" step="0.01" max={total} value={time} disabled={busy} aria-label={u.seekLabel} onChange={e=>stop(+e.target.value)}/></div>
 {busy?<><progress aria-label={u.exportWorking} value={time} max={total}/><span>{u.exportWorking} {Math.floor(time/total*100)}%</span><button onClick={()=>stop(0)}>{u.exportCancel}</button></>:<><div className="inline"><button disabled={mode==='loading'} aria-pressed={playing} onClick={()=>playing?stop():run()}>{playing?u.pause:u.play}</button><button onClick={()=>stop(0)}>{u.stop}</button></div>
 {movie?<><a className="ss-primary" href={movie.url} download={'faceless-video.'+movie.ext} data-download data-state="ready">{u.downloadAgain} {movie.ext.toUpperCase()}</a>{mode==='result'&&<small>After watching the file, <a href="/contact/" data-shipsite-review-prompt>share a private review</a> if you like. We’ll ask separately before publishing anything.</small>}</>:<PrimaryAction data-tool-primary data-jtbd-action data-primary disabled={mode==='loading'} onClick={()=>run(true)}>{u.exportVideo}</PrimaryAction>}{mode==='error'&&<p role="alert">{error}</p>}</>}
 </div>
 <fieldset disabled={busy} className="timeline"><div className="inline"><strong>{u.scenesLabel} ({scenes.length})</strong><select aria-label={u.aspectLabel} id="ratio" data-input="ratio" value={ratio} onChange={e=>{update({});ratioSet(e.target.value)}}>{['9:16','1:1','16:9'].map(x=><option key={x}>{x}</option>)}</select></div>
 <div className="list">{scenes.map((s,i)=><div key={i} data-scene className={index===i?'current':''}><button className="jump" onClick={()=>stop(scenes.slice(0,i).reduce((n,x)=>n+x.seconds,0))}>{s.text||u.sceneWord+" "+(i+1)}</button><div className="inline"><button disabled={!i} aria-label={u.moveUp} onClick={()=>move(i,-1)}>↑</button><button disabled={i===scenes.length-1} data-move-down aria-label={u.moveDown} onClick={()=>move(i,1)}>↓</button><label><input type="number" aria-label={u.sceneDuration} min={1} max={600} value={s.seconds} onChange={e=>patch(i,{seconds:Math.min(600,Math.max(1,+e.target.value))})}/> s</label><button aria-label={u.removeScene} onClick={()=>update({scenes:scenes.filter((_,j)=>j!==i)})}>×</button></div>
 <details><summary>{u.sceneWord} {i+1}</summary><label>{u.sceneText}<textarea aria-label={u.sceneText+' '+(i+1)} value={s.text} onChange={e=>patch(i,{text:e.target.value})}/></label><label>{u.sceneAsset}<select value={s.asset} onChange={e=>patch(i,{asset:e.target.value})}><option value="">{u.assetGenerated}</option>{options(true)}</select></label><label>{u.assignNarration}<select value={s.voice} onChange={e=>patch(i,{voice:e.target.value})}><option value="">{u.assignNone}</option>{options()}</select></label>
 {(['start','offset'] as const).map(k=><label key={k}>{k==='start'?u.captionStart:u.sceneOffset}<input type="number" min={0} step={.1} value={s[k]} onChange={e=>patch(i,{[k]:Math.max(0,+e.target.value)})}/></label>)}<label><input type="checkbox" checked={s.fade} onChange={e=>patch(i,{fade:e.target.checked})}/>{u.sceneFade}</label></details></div>)}</div></fieldset>
 <fieldset disabled={busy||mode==='loading'} className="options"><details><summary>{u.moreOptions}</summary><div className="settings"><label>{u.exportSize}<select id="resolution" value={size} onChange={e=>{update({});sizeSet(+e.target.value)}}>{[720,1080].map(x=><option key={x} value={x}>{x}p</option>)}</select></label>
 {(['music','narration'] as const).map((k,i)=><label key={k}>{i?u.assignNarration:u.assignMusic}<select id={i?'voice':'music'} value={cut[k]} onChange={e=>update({[k]:e.target.value})}><option value="">{u.assignNone}</option>{options()}</select></label>)}
 {(['speech','bed'] as const).map((k,i)=><label key={k}>{i?u.musicLevel:u.narrationLevel} {Math.round(cut[k]*100)}%<input type="range" min={0} max={1} step={.01} value={cut[k]} onChange={e=>update({[k]:+e.target.value})}/></label>)}
 <label>{u.brandLabel}<input value={cut.brand} onChange={e=>update({brand:e.target.value})}/></label>{(['ink','ground'] as const).map((k,i)=><label key={k}>{i?u.groundLabel:u.inkLabel}<input type="color" value={cut[k]} onChange={e=>update({[k]:e.target.value})}/></label>)}</div></details>
 <button className="quiet" onClick={()=>{media.forEach(m=>URL.revokeObjectURL(m.url));setScript('');update(blank,0);localStorage.removeItem(key)}}>{u.resetEditor}</button></fieldset></>}
 </div></section>
}
