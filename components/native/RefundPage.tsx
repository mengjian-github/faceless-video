import {Section} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {PolicyText} from './PolicyText'
import {uiStringsFor} from '@/lib/ui-strings'
export default function RefundPage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main className="policy Refund" id="main"><article>
<Section level={1} title={c.h1} lead={c.heroText} className="ss-inner-top"><a className="ss-primary" href="/contact/">{u.billingHelp}</a></Section>
{c.sections.map((s,i)=><Section key={s.id} id={s.id} title={s.title} band={!i}><PolicyText text={s.body}/></Section>)}
<Section><a href="/">{u.editorHome}</a></Section></article></main><SiteFooter config={config}/></>}
