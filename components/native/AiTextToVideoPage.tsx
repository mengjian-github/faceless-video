import {HeroTool,Section,Faq,Cards,Closing,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import {DataTable} from './DataTable'
import Editor from './Editor'

type Item={title?:string;body?:string}
type Demo={src:string;poster:string;label:string}
type AiExtras={demo?:Demo;script?:string}

/** The item cards' equal-width gallery; each item is one card with its heading and its body. */
function Gallery({items}:{items:readonly unknown[]}) {
  const list=items as Item[]
  return <Cards>{list.map((item,i)=><div key={i}>{item.title?<h3>{inline(item.title)}</h3>:null}{item.body?<p>{inline(item.body)}</p>:null}</div>)}</Cards>
}

/** The /ai/ page: the same local editor, for visitors searching for free AI text to video. */
export default function AiTextToVideoPage({config,route,content:c}:NativeRouteProps){
  const u=uiStringsFor(config.language)
  const cta=c.ctas?.[0]
  const actionHref=cta?.href ?? '#film'
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main">
  <HeroTool title={c.h1} id="editor" intro={c.heroText} className="ss-inner-top"><Editor u={u}/></HeroTool>
  {c.sections.map(s=>{
    const items=s.items as unknown as Item[]|undefined
    const extra=s as unknown as AiExtras
    return <Section key={s.id} id={s.id} title={s.title} band={s.id==='free-comparison'}>
      {s.body?s.body.split('\n\n').map((part,j)=><p key={j}>{inline(part)}</p>):null}
      {extra.script?<blockquote>{extra.script.split(/\n\s*\n/).map((line,j)=><p key={j}>{line}</p>)}</blockquote>:null}
      {extra.demo?<figure className="ss-stack">
        <video controls playsInline preload="none" width={288} poster={extra.demo.poster} src={extra.demo.src} aria-label={extra.demo.label}/>
        <figcaption>{extra.demo.label}</figcaption>
      </figure>:null}
      {s.steps?<ol className="steps">{s.steps.map((step,j)=><li key={j}><strong>{step.title}</strong><p>{inline(step.body)}</p></li>)}</ol>:null}
      {s.table?<DataTable table={s.table}/>:null}
      {items?.length?<Gallery items={items}/>:null}
    </Section>
  })}
  {c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}
  <Closing title={cta?.label ?? 'Add your script'} action={<a className="ss-primary" href={actionHref}>{cta?.label ?? 'Add your script'}</a>}/>
  </main><SiteFooter config={config}/></>
}