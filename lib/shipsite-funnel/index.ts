export const eventAliases:Record<string,string>={}
let installed=false
export function installShipsiteFunnel(track:(name:string,props:Record<string,string>)=>void,mayReport=()=>true){
 if(installed)return; installed=true
 const props=(el:HTMLElement)=>{const d=el.dataset;return {moment:d.shipsiteMoment||d.shipsitePaywall||'page',offer_id:d.shipsiteOffer||'',tier_id:d.product||'',variant:d.variant||'',experiment:d.experiment||''}}
 document.addEventListener('click',e=>{const el=(e.target as Element)?.closest<HTMLElement>('[data-shipsite-cta]');if(!el||!mayReport())return;const data=props(el);if(el instanceof HTMLAnchorElement){const url=new URL(el.href);for(const [k,v] of Object.entries(data))if(v)url.searchParams.set(k,v);el.href=url.href}track('cta_click',data)},true)
 const seen=new WeakSet<Element>();const io=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting&&mayReport()){io.unobserve(e.target);track('paywall_shown',props(e.target as HTMLElement))}})
 const scan=()=>document.querySelectorAll('[data-shipsite-paywall]').forEach(el=>{if(!seen.has(el)){seen.add(el);io.observe(el)}});scan();new MutationObserver(scan).observe(document.body,{subtree:true,childList:true})
}
