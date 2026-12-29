'use client'
import {useEffect,useState} from 'react'
import {Section,Faq,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import type {PageContent} from '@/lib/content'
import {uiStringsFor} from '@/lib/ui-strings'

type TableData=NonNullable<PageContent['sections'][number]['table']>
function DataTable({table}:{table:TableData}){
 return <div className="ss-scroll"><table><caption>{table.caption} {table.lastCheckedAt&&<time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>}</caption><thead><tr>{table.columns.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{table.rows.map((r,i)=><tr key={i}>{r.cells.map((x,j)=>j?<td key={j}>{x}</td>:<th key={j} scope="row">{x}</th>)}</tr>)}</tbody></table></div>
}

export default function PricingPage({config,route,content:c}:NativeRouteProps){
 const u=uiStringsFor(config.language)
 const [year,set]=useState(false)
 const paragraphs=u.sampleScript.trim().split(/\n\s*\n/).map(text=>text.trim())
 const versionCount=4 // Hypothetical complete cuts, independent of the local scene count.
 const comparison=c.sections.find(s=>s.id==='compare')!
 type Limits={usage_per_month:number;versions_per_batch:number;style_presets:number}
 const [catalog,update]=useState<Record<string,Limits>>({})
 useEffect(()=>{
  fetch('/api/pay/plan',{cache:'no-store'}).then(r=>r.json()).then(data=>{
   update(Object.fromEntries(data.plans.map((p:{id:string;limits:Limits})=>[p.id,p.limits])))
  }).catch(()=>{})
 },[])
 const allowance=(name:string)=>catalog[name.toLowerCase()+(year&&name!=='Free'?'-year':'')]
 const fields:(keyof Limits)[]=['usage_per_month','versions_per_batch','style_presets']
 const table=comparison.table!
 const rows=table.rows.map((row,i)=>({...row,cells:table.columns.map((name,j)=>{
  if(!j)return row.cells[0]
  const limits=allowance(name)
  return limits?.usage_per_month ? String(limits[fields[i]]) : '—'
 })}))
 const cuts=(name:string)=>{
  const n=allowance(name)?.versions_per_batch
  return n===2?'two':n===4?'four':String(n)
 }
 const hero=allowance('Creator')&&allowance('Studio') ? c.heroText?.replace('two cuts',`${cuts('Creator')} cuts`).replace('four with',`${cuts('Studio')} with`) : c.heroText?.split('. ')[1]
 const plans=table.columns.flatMap(name=>{
  if(name!=='Creator'&&name!=='Studio')return []
  const perBatch=allowance(name)?.versions_per_batch
  if(!perBatch)return []
  const batches=Math.ceil(versionCount/perBatch)
  const groups=Array.from({length:batches},(_,batch)=>{
   const first=batch*perBatch+1
   const last=Math.min(versionCount,first+perBatch-1)
   const count=last-first+1
   return `Batch ${batch+1}: cuts ${first}–${last} (${count} ${count===1?'version':'versions'})`
  })
  return [{name,perBatch,batches,groups}]
 })
 return <><SiteHeader config={config} currentPath={route.path}/><main id="main" className="pricing">
  <Section level={1} title={c.h1} lead={hero} className="ss-inner-top"><p>{u.existingBuyer} <a id="billing" href="/api/pay/portal" data-shipsite-billing-portal="">{u.manageBuyer}</a></p></Section>
  {c.sections.map(s=>s.id==='compare'?<Section key={s.id} id={comparison.id} title={comparison.title} lead={comparison.body}><DataTable table={{...table,rows}}/></Section>:<Section key={s.id} id={s.id} title={s.title} lead={s.id!=='batch-example'?s.body:allowance('Creator')?s.body?.replace('two versions',`${cuts('Creator')} versions`):s.body?.split(' On Creator')[0]} band={!!s.items} className={s.id==='batch-example'?'head-centre':undefined}>
   {s.id==='batch-example'&&<>
    <div className="ss-scroll"><table><caption>One local video · {paragraphs.length} scenes. Nothing is uploaded or rendered in the cloud.</caption><thead><tr><th scope="col">Input paragraph</th><th scope="col">Free editor result</th></tr></thead><tbody>{paragraphs.map((caption,i)=>{const seconds=Math.max(3,Math.ceil(caption.split(/\s+/).length/3));return <tr key={caption}><td>{caption}</td><td><strong>Scene {i+1} · {seconds} seconds</strong><br/>Caption: “{caption}”</td></tr>})}</tbody></table></div>
    <div className="ss-scroll"><table><caption>{versionCount}-version estimate from plan limits (no cloud jobs run)</caption><thead><tr><th scope="col">Plan</th><th scope="col">Arithmetic</th><th scope="col">Complete video versions</th></tr></thead><tbody>{plans.map(plan=><tr key={plan.name}><th scope="row">{plan.name}</th><td>{versionCount} ÷ {plan.perBatch} = {plan.batches} {plan.batches===1?'batch':'batches'}</td><td>{plan.groups.map((group,index)=><span key={group}>{index>0&&'; '}{group}</span>)}</td></tr>)}</tbody></table></div>
   </>}
   {s.items&&<><div className="period">{[u.monthlyLabel,u.annualLabel].map((t,i)=><button key={i} aria-pressed={year===!!i} onClick={()=>set(!!i)}>{t}</button>)}</div><div className="offers">{s.items.map((it,i)=>{
    const plan=['free','creator','creator-year','studio','studio-year'][i]
    const inactive=plan!=='free' && year!==plan.endsWith('-year')
    const cost=it.body.match(/^\$[\d]+(?:\.\d+)?,?/)?.[0]||''
    const limits=catalog[plan]
    const description=it.body.slice(cost.length).replace(/ \d+ batches a month .+$/,limits?
     ` ${limits.usage_per_month} batches a month · ${limits.versions_per_batch} versions per batch · ${limits.style_presets} style presets.`:'')
    return <article hidden={inactive} data-shipsite-paywall={i?'':undefined} data-shipsite-offer={i?plan:undefined} data-shipsite-moment={i?'page':undefined} key={plan} className={(i===1||i===2)?'popular':''}><h3>{it.title}</h3>{(i===1||i===2)?<span className="recommended">{u.recommended}</span>:null}<p><strong>{cost}</strong><span className="ss-small">{description}</span></p>{i===0?c.ctas?.slice(0,1).map(a=><a key={a.href} href={a.href} className="ss-primary">{a.label}</a>):<a className="ss-primary" href={`/api/pay/checkout?plan=${plan}`} data-shipsite-checkout="" data-product={plan} data-shipsite-cta="" data-shipsite-moment="page" data-shipsite-offer={plan}>{c.ctas![i].label}</a>}</article>})}</div></>}
   {s.table&&<DataTable table={s.table}/>}
   {s.steps&&<ol className="steps plans">{s.steps.map(step=><li key={step.title}><h3>{step.title}</h3><p>{inline(step.body)}</p></li>)}</ol>}
  </Section>)}
  {c.faq&&<Section title={u.faqTitle}><Faq items={c.faq}/></Section>}
 </main><SiteFooter config={config}/></>
}
