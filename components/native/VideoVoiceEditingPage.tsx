import {Section,Faq,Cards,Closing,inline,Points} from '../Layout'
import {DataTable} from './DataTable'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'

type Item={title?:string;body?:string}

/** The item cards' equal-width gallery; each item is one card with its heading and its body. */
function Gallery({items}:{items:readonly unknown[]}) {
  const list=items as Item[]
  return <Cards>{list.map((item,i)=><div key={i}>{item.title?<h3>{inline(item.title)}</h3>:null}{item.body?<p>{inline(item.body)}</p>:null}</div>)}</Cards>
}

/** The /video-voice-editing/ guide: which app to trust with narration and the mix. Content only — the tool it points at lives on the home page. */
export default function VideoVoiceEditingPage({config,route,content:c}:NativeRouteProps){
  const u=uiStringsFor(config.language)
  const cta=c.ctas?.[0]
  const actionHref=cta?.href ?? '/'
  const action=cta?<a className="ss-primary" href={actionHref}>{cta.label}</a>:null
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main">
  <Section level={1} title={c.h1} lead={c.heroText} className="ss-inner-top">{action?<p>{action}</p>:null}</Section>
  {c.sections.map(s=>{
    const items=s.items as unknown as Item[]|undefined
    // The "Do the voice mix" section is an ordered route through the editor: a numbered list, not cards.
    const steps=s.id==='steps'?items:undefined
    const gallery=s.id==='steps'?undefined:items
    return <Section key={s.id} id={s.id} title={s.title} band={s.id==='export-check'} aside={s.aside?.items?.length?<Points items={s.aside.items}/>:undefined}>
      {s.body?<p>{inline(s.body)}</p>:null}
      {s.table?<DataTable table={s.table}/>:null}
      {steps?.length?<ol className="steps">{steps.map((step,j)=><li key={j}><strong>{step.title}</strong><p>{inline(step.body)}</p></li>)}</ol>:null}
      {gallery?.length?<Gallery items={gallery}/>:null}
    </Section>
  })}
  {c.lastUpdated||route.lastModified?<p className="ss-hint"><time dateTime={c.lastUpdated??route.lastModified}>{`Last updated on ${c.lastUpdated??route.lastModified}`}</time></p>:null}
  {c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}
  <Closing title={cta?.label ?? 'Open the editor'} action={action ?? <a className="ss-primary" href="/">Open the editor</a>}/>
  </main><SiteFooter config={config}/></>
}
