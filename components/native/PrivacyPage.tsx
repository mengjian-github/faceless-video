import {Section} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {PolicyText} from './PolicyText'
import {uiStringsFor} from '@/lib/ui-strings'
export default function PrivacyPage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main className="policy Privacy" id="main"><article>
<Section level={1} title={c.h1} lead={c.heroText} band className="ss-inner-top"/>
{c.sections.map((s,i)=><Section key={s.id} id={s.id} title={s.title} band={i%2===0}><PolicyText text={s.body}/>
{s.items?.map(item=><div key={item.title}><h3>{item.title}</h3><PolicyText text={item.body || ''}/></div>)}</Section>)}
<Section><a href="/">{u.editorHome}</a></Section></article></main><SiteFooter config={config}/></>}
