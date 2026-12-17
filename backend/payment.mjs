import catalog from './catalog.mjs';
import {handleAuth} from './auth.mjs';
const json=Response.json;
const fail=(status,error)=>Response.json({error},{status});
const redirect=location=>new Response(null,{status:303,headers:{location,'Cache-Control':'no-store'}});
export async function payment(request,env,url) {
  const live = env.SHIPSITE_ENVIRONMENT === 'production';
  const key = live ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
  const mode = /^[sr]k_live_/.test(key) ? 'live':'test';
  const tiers = live ? catalog.live : catalog.test;
  const project = env.SHIPSITE_PROJECT_ID;
  const path = url.pathname;
  const products = Object.fromEntries(Object.entries(tiers).map(([id,t])=>[id,t.product]));
  if(path==='/api/pay/status') return json({ok:true,keysBound:!!key,mode,project,products});
  async function stripe(resource,params,idem) {
    if(!project || !key || live !== (mode==='live')) throw Error('configuration');
    const headers={Authorization:`Bearer ${key}`,'Stripe-Version':'2024-06-20'};
    if(idem) headers['Idempotency-Key']=idem;
    const res=await fetch('https://api.stripe.com/v1/'+resource,{method:params?'POST':'GET',headers,body:params?new URLSearchParams(params):undefined});
    if(!res.ok) throw Error('Stripe');
    return res.json();
  }
  const db=env.DB;
  async function sync(customer) {
    const subs=await stripe(`subscriptions?customer=${encodeURIComponent(customer)}&status=active`);
    for(const sub of subs.data){
      const tier=Object.keys(tiers).find(t=>tiers[t].price===sub.items.data[0]?.price.id);
      if(!tier) continue;
      await db.prepare('UPDATE billing_accounts SET subscription=?,tier=?,paid=1 WHERE customer=?').bind(sub.id,tier,customer).run();
      return tier;
    }
    await db.prepare("UPDATE billing_accounts SET subscription=NULL,tier='free' WHERE customer=?").bind(customer).run();
    return 'free';
  }
  if(path==='/api/pay/webhook') {
    if(request.method!=='POST') return fail(405,'invalid_request');
    const secret=live?env.PAYMENT_WEBHOOK_SECRET:env.PAYMENT_TEST_WEBHOOK_SECRET;
    const parts=(request.headers.get('Stripe-Signature')||'').split(',');
    const time=Number(parts.find(s=>s.startsWith('t='))?.slice(2));
    if(!secret || !time || Math.abs(Date.now()/1000-time)>300) return fail(400,'invalid_signature');
    const raw=await request.text(), enc=new TextEncoder();
    const hmac=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
    let valid=false;
    for(const sig of parts) if(/^v1=[a-f0-9]{64}$/.test(sig)) valid ||= await crypto.subtle.verify('HMAC',hmac,Uint8Array.from(sig.slice(3).match(/../g),h=>parseInt(h,16)),enc.encode(`${time}.${raw}`));
    if(!valid) return fail(400,'invalid_signature');
    const event=JSON.parse(raw), obj=event.data.object;
    if(event.livemode!==live || !obj.customer) return json({ok:true});
    const row=await db.prepare('SELECT * FROM billing_accounts WHERE customer=?').bind(obj.customer).first();
    if(!row) return json({ok:true});
    const tier=await sync(row.customer);
    const refund=event.type==='charge.refunded';
    if(refund || event.type==='invoice.paid') {
      const amount=refund?obj.amount_refunded-(event.data.previous_attributes?.amount_refunded||0):obj.amount_paid;
      const props={tier:tier==='free'?row.tier:tier,amount_usd:amount/100};
      await db.prepare('INSERT OR IGNORE INTO shipsite_events(id,name,path,props,created_at) VALUES(?,?,?,?,?)').bind(event.id,refund?'refund':'purchase','/pricing/',JSON.stringify(props),new Date().toISOString()).run();
    }
    return json({ok:true});
  }
  if(!['/api/pay/checkout','/api/pay/portal','/api/pay/return'].includes(path)) return fail(404,'not_found');
  if(/\b(Googlebot|bingbot|GPTBot|ClaudeBot|bot|crawler|spider)\b/i.test(request.headers.get('user-agent')||'')) return fail(403,'forbidden');
  const plan=url.searchParams.get('plan');
  if(path.endsWith('/checkout')&&!Object.hasOwn(tiers,plan)) return fail(400,'invalid_plan');
  const me=await handleAuth(request,env,'/api/auth/me');
  if(!me.ok) return redirect('/api/auth/google/start?returnTo='+encodeURIComponent(path+url.search));
  const account=(await me.json()).user.email;
  const lookup=()=>db.prepare('SELECT * FROM billing_accounts WHERE account=?').bind(account).first();
  let row=await lookup();
  if(!row){
    if(!path.endsWith('/checkout')) return redirect('/pricing/');
    const customer=await stripe('customers',{email:account,'metadata[shipsite_project_id]':project},`${project}:${account}`);
    await db.prepare('INSERT OR IGNORE INTO billing_accounts(account,customer) VALUES(?,?)').bind(account,customer.id).run();
    row=await lookup();
  }
  const customer=row.customer;
  const active=await sync(customer);
  if(path.endsWith('/return')) return redirect('/');
  if(active!=='free'||path.endsWith('/portal')) return redirect((await stripe('billing_portal/sessions',{customer,return_url:url.origin+'/pricing/'})).url);
  const tier=tiers[plan];
  const params={customer,mode:'subscription','line_items[0][price]':tier.price,'line_items[0][quantity]':'1',success_url:url.origin+'/api/pay/return',cancel_url:url.origin+'/pricing/'};
  for(const prefix of ['metadata','subscription_data[metadata]']){
    params[prefix+'[shipsite_project_id]']=project;
    params[prefix+'[shipsite_tier_id]']=plan;
  }
  if(tier.coupon && !row.paid && !(await stripe(`subscriptions?customer=${customer}&status=all&limit=1`)).data.length) params['discounts[0][coupon]']=tier.coupon;
  const session = await stripe('checkout/sessions',params);
  if (!session.url) return redirect('/pricing/');
  const tags = { tier: plan, moment: 'page', offer: plan };
  await db.prepare('INSERT INTO shipsite_events(id,name,path,props,created_at) VALUES(?,?,?,?,?)')
    .bind(crypto.randomUUID(),'checkout_started','/pricing/',JSON.stringify(tags),new Date().toISOString())
    .run().catch(() => console.warn('Checkout analytics unavailable'));
  return redirect(session.url);
}
