'use client'
import { usePathname } from 'next/navigation'
import { AccountArea } from '../AccountArea'
import { Header, Footer } from '../Layout'
import type {NativeRouteProps} from '../native/registry'
import {uiStringsFor} from '@/lib/ui-strings'
type Chrome = Pick<NativeRouteProps,'config'> & {currentPath?:string}
function Brand({config}:Chrome){return <a href="/" className="brand">{config.brandLogo&&<img width="36" height="36" alt="" src={config.brandLogo}/>}{config.brandName}</a>}
export function SiteHeader({config,currentPath}:Chrome){
 const t=uiStringsFor(config.language)
 const pathname=usePathname()
 const here=(pathname||currentPath||'/').replace(/\/?$/,'/')
 return <><a className="skip" href="#main">{t.skipToContent}</a><Header actions={<AccountArea labels={{signIn:"Sign in with Google"}} />} brand={<Brand config={config}/>} menuLabel={t.menu} links={config.nav.map(l=><a key={l.href} href={l.href} aria-current={here===l.href.replace(/\/?$/,'/')?'page':undefined}>{l.label}</a>)}/></>
}
export function SiteFooter({config}:Chrome){return <Footer smallprint={config.footerNote}><Brand config={config}/>{config.footerGroups?.map(g=><nav key={g.title} aria-label={g.title}><strong>{g.title}</strong>{g.links.map(l=><a key={l.href} href={l.href}>{l.label}</a>)}</nav>)}</Footer>}
