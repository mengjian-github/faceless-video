import {HeroTool,Section,Faq,Closing,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import Editor from './Editor'
export default function HomePage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main id="main"><HeroTool title={c.h1} id="maker" intro={c.heroText}><Editor u={u}/></HeroTool>
{c.sections.map((s,i)=><Section key={s.id} id={s.id} title={s.title} band={i%2===0}><p>{inline(s.body)}</p>{s.steps&&<ol className="steps">{s.steps.map((text,j)=><li key={j}><strong>{text.title}</strong><p>{inline(text.body)}</p></li>)}</ol>}</Section>)}
{c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}<Closing title={c.h1} action={<a className="ss-primary" href="#maker">{u.splitReady}</a>}/></main><SiteFooter config={config}/></>}
