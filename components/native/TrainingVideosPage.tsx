import {Section,Faq,Cards,Closing,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'

type Item={title?:string;body?:string}

/** The item cards' equal-width gallery; each item is one card with its heading and its body. */
function Gallery({items}:{items:readonly unknown[]}) {
  const list=items as Item[]
  return <Cards>{list.map((item,i)=><div key={i}>{item.title?<h3>{inline(item.title)}</h3>:null}{item.body?<p>{inline(item.body)}</p>:null}</div>)}</Cards>
}

/** The /training-videos/ guide: slides plus your own narration, scene by scene. Content only — the tool it points at lives on the home page. */
export default function TrainingVideosPage({config,route,content:c}:NativeRouteProps){
  const u=uiStringsFor(config.language)
  const cta=c.ctas?.[0]
  const actionHref=cta?.href ?? '/#film'
  const action=<a className="ss-primary" href={actionHref}>{cta?.label ?? 'Open the editor with your training script'}</a>
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main">
  <Section level={1} title={c.h1} lead={c.heroText} className="ss-inner-top"><p>{action}</p></Section>
  {c.sections.map(s=>{
    const items=s.items as unknown as Item[]|undefined
    // Five or more items would render as Cards in three or four columns — under
    // 45 characters a line; give those the reading measure as a numbered list instead.
    const cards=items&&items.length<5?items:undefined
    const wide=items&&items.length>=5?items:undefined
    return <Section key={s.id} id={s.id} title={s.title} band={s.id==='worked-example'}>
      {s.body?s.body.split('\n\n').map((part,j)=><p key={j}>{inline(part)}</p>):null}
      {cards?.length?<Gallery items={cards}/>:null}
      {wide?.length?<ol className="steps">{wide.map((item,j)=><li key={j}><strong>{item.title}</strong><p>{inline(item.body)}</p></li>)}</ol>:null}
    </Section>
  })}
  {c.lastUpdated||route.lastModified?<p className="ss-hint"><time dateTime={c.lastUpdated??route.lastModified}>{`Last updated on ${c.lastUpdated??route.lastModified}`}</time></p>:null}
  {c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}
  <Closing title={cta?.label ?? 'Open the editor with your training script'} action={action}/>
  </main><SiteFooter config={config}/></>
}
