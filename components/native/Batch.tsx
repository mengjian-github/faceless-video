import {useState,useEffect} from 'react'
import type {Cut} from './film'
const styles=[['Midnight','#111827','#ffffff'],['Paper','#fffbeb','#272012'],['Ocean','#073b4c','#a7f3d0'],['Plum','#401645','#ffedd5'],['Forest','#123524','#ffffff'],['Cherry','#800020','#fff7ed'],['Slate','#334155','#fef08a'],['Sand','#fde68a','#451a03'],['Ice','#cffafe','#172554'],['Mint','#dcfce7','#14532d'],['Rose','#ffe4e6','#500724'],['Mono','#000000','#ffffff']]
export function Batch({cut,apply,disabled}:{cut:Cut;apply:(c:Partial<Cut>)=>void;disabled:boolean}){
 const [limits,set]=useState<{versions_per_batch:number;style_presets:number;usage_per_month:number}>(),[start,choose]=useState(0),[versions,show]=useState<typeof styles>([]),[message,note]=useState(''),[pending,wait]=useState(false)
 useEffect(()=>{fetch('/api/pay/plan',{cache:'no-store'}).then(r=>r.json()).then(data=>set(data.plans.find((p:{id:string})=>p.id===data.plan)?.limits)).catch(()=>{})},[])
 if(!limits?.style_presets)return null
 const options=styles.slice(0,limits.style_presets)
 async function compare(){
  if(!limits)return
  wait(true)
  try{
   const res=await fetch('/api/pay/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
   if(!res.ok){note(res.status===429?'Monthly batch allowance reached. Single exports remain free.':'Check your subscription and try again.');return}
   const {remaining}=await res.json()
   show(Array.from({length:limits.versions_per_batch},(_,i)=>options[(start+i)%options.length]))
   note(`${remaining} batches left this month. Select a version to preview and export.`)
  }catch{note('Could not check your allowance. Try again.')}finally{wait(false)}
 }
 return <details><summary>Compare styles in a batch</summary><fieldset disabled={disabled||pending}>
 <label>First style <select value={start} onChange={e=>choose(Number(e.target.value))}>{options.map(([name],i)=><option value={i} key={name}>{name}</option>)}</select></label>
 <button type="button" onClick={compare}>Create {limits.versions_per_batch} versions (1 of {limits.usage_per_month} monthly batches)</button>
 <p role="status">{message}</p>
 {versions.map(([name,ground,ink])=><button type="button" key={name} style={{backgroundColor:ground,color:ink}} onClick={()=>apply({ground,ink})}>{name}: {cut.scenes[0].text.slice(0,60)}</button>)}
 </fieldset></details>
}
