import {Section,Faq,Cards,Closing,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import {DataTable} from './DataTable'

type Item={title?:string;body?:string}

/** The /free-ai-anime-video-generator/ guide: a content page, no tool on it — it sends the reader to the editor on "/". */
export default function AiAnimePage({config,route,content:c}:NativeRouteProps){
  const u=uiStringsFor(config.language)
  const cta=c.ctas?.[0]
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main">
  <Section level={1} title={c.h1} lead={c.heroText} className="ss-inner-top"/>
  {c.sections.map(s=>{
    const items=s.items as unknown as Item[]|undefined
    return <Section key={s.id} id={s.id} title={s.title}>
      {s.body?<p>{inline(s.body)}</p>:null}
      {s.steps?<ol className="steps">{s.steps.map((step,j)=><li key={j}><strong>{step.title}</strong><p>{inline(step.body)}</p></li>)}</ol>:null}
      {s.table?<DataTable table={s.table}/>:null}
      {items?.length?<Cards>{items.map((item,i)=><div key={i}>{item.title?<h3>{inline(item.title)}</h3>:null}{item.body?<p>{inline(item.body)}</p>:null}</div>)}</Cards>:null}
    </Section>
  })}
  <Section id="related" title="Keep going">
    <p>Generated clips are one route to a finished video. The same editor also turns a pasted story into one, in the <a href="/reddit-story-video/">Reddit story video maker</a> guide, and photos plus a voice track into Shorts, in the <a href="/youtube-shorts/">faceless YouTube Shorts</a> guide.</p>
    {c.lastUpdated?<p className="ss-hint"><time dateTime={c.lastUpdated}>{`Last updated on ${c.lastUpdated}`}</time></p>:null}
  </Section>
  {c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}
  <Closing title="From generated clips to a finished video" action={<a className="ss-primary" href={cta?.href ?? '/'}>{cta?.label ?? 'Try the free editor'}</a>}/>
  </main><SiteFooter config={config}/></>
}
