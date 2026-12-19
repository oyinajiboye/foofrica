const {test,before,after,beforeEach}=require('node:test')
const assert=require('node:assert/strict')
const {createHmac}=require('node:crypto')
Object.assign(process.env,{NODE_ENV:'test',SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'test-anon',SUPABASE_SERVICE_ROLE_KEY:'test-service',JWT_SECRET:'test-secret',STRIPE_WEBHOOK_SECRET:'whsec_test',JOBS_SECRET:'x'.repeat(32)})
global.fetch=async()=>{throw new Error('Unexpected external request')}
const {supabaseAdmin:db}=require('../dist/lib/supabase')
const {build}=require('../dist/index')
const {verifyStripeSignature}=require('../dist/routes/billing')
const {canMessage,publicProfile,canViewProfile,filterContent}=require('../dist/services/access.service')
const {updateSettingsSchema}=require('../dist/schemas/settings.schemas')
const actor='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',record='33333333-3333-4333-8333-333333333333'
let app,responder,rpc,writes,queries
const profile={id:actor,username:'player',user_type:'player',display_name:'Player'}
const headers={authorization:'Bearer valid'}
db.auth.getUser=async token=>({data:{user:token==='valid'?{id:actor,email:'player@example.com'}:null},error:null})
db.from=table=>{const calls=[];const chain=new Proxy({}, {get:(_,method)=>method==='then'?(resolve,reject)=>Promise.resolve(responder(table,calls)).then(resolve,reject):(...args)=>{calls.push([method,...args]);queries.push({table,method,args});if(['insert','upsert','update','delete'].includes(method))writes.push({table,method,args});return chain}});return chain}
db.rpc=async(name,args)=>rpc(name,args)
before(async()=>{app=await build()})
after(async()=>{await app.close()})
beforeEach(()=>{writes=[];queries=[];responder=table=>({data:table==='profiles'?profile:table==='blocked_users'?[]:null,error:null});rpc=()=>({data:null,error:null})})
test('new feature endpoints require authentication',async()=>{
 for(const url of ['/api/settings/account','/api/settings/layers','/api/settings/security/sessions','/api/messages/invitations','/api/messages/calls','/api/notifications/preferences','/api/notifications/analytics','/api/billing','/api/support/tickets','/api/account-data/history/search'])assert.equal((await app.inject({url})).statusCode,401,url)
 assert.equal(writes.length,0)
})
test('settings rejects unknown fields, inverted ages, bad locales and excessive muted words',()=>{
 for(const body of [{is_admin:true},{discovery_min_age:30,discovery_max_age:20},{timezone:'Mars/Olympus'},{language:'not_a_locale'},{muted_words:Array(101).fill('spam')}])assert.equal(updateSettingsSchema.safeParse(body).success,false)
 assert.deepEqual(updateSettingsSchema.parse({muted_words:['SPAM','spam'],profile_visibility:'members',who_can_dm:'verified'}).muted_words,['spam'])
})
test('members-only privacy blocks guests and physical details remain hidden',async()=>{
 responder=table=>({data:table==='user_settings'?{profile_visibility:'members',show_age:false,show_location:false,show_height_weight:false,show_stats:false,show_club_history:false}:[],error:null})
 assert.equal(await canViewProfile(undefined,other),false)
 assert.equal(await canViewProfile(actor,other),true)
 const safe=await publicProfile(actor,{id:other,fcm_token:'secret',is_admin:true,country:'NG',city:'Lagos',player_profile:{date_of_birth:'2000-01-01',height_cm:180,weight_kg:70,current_club_id:record},stats:[1]})
 assert.equal(safe.country,null);assert.equal(safe.player_profile.height_cm,null);assert.equal(safe.player_profile.date_of_birth,null);assert.equal(safe.player_profile.current_club_id,null);assert.equal(safe.fcm_token,undefined);assert.equal(safe.stats,undefined)
})
test('following DM policy checks the recipient follows sender, verified policy rejects unverified sender',async()=>{
 responder=table=>({data:table==='user_settings'?{who_can_dm:'following'}:table==='follows'?{follower_id:other}:[],error:null})
 assert.equal(await canMessage(actor,other),true)
 assert.ok(queries.some(q=>q.table==='follows'&&q.method==='eq'&&q.args[0]==='follower_id'&&q.args[1]===other))
 responder=table=>({data:table==='user_settings'?{who_can_dm:'verified'}:table==='profiles'?{user_type:'scout',is_verified:false}:[],error:null})
 assert.equal(await canMessage(actor,other),false)
})
test('content filters suppress muted words and disabled polls but preserve own content',async()=>{
 responder=()=>({data:{muted_words:['#spam'],show_fan_polls:false},error:null})
 const visible=await filterContent(actor,[{id:'1',author_id:other,content:'SPAM'},{id:'2',author_id:other,post_type:'poll'},{id:'3',author_id:actor,content:'spam'},{id:'4',author_id:other,content:'training'}])
 assert.deepEqual(visible.map(p=>p.id),['3','4'])
})
test('layer activation uses authenticated actor and rejects client verification fields',async()=>{
 rpc=(name,args)=>{assert.equal(name,'manage_profile_layer');assert.equal(args.actor,actor);assert.equal(args.operation,'activate');return {data:{role:'scout'},error:null}}
 const response=await app.inject({method:'PUT',url:'/api/settings/layers/scout/active',headers});assert.equal(response.statusCode,200,response.body)
 assert.equal((await app.inject({method:'POST',url:'/api/settings/layers',headers,payload:{role:'scout',is_verified:true}})).statusCode,400)
})
test('shared media and calls reject non-participants before accessing payloads',async()=>{
 responder=table=>({data:table==='profiles'?profile:table==='conversations'?{participant_ids:[other]}:null,error:null})
 for(const [method,url,payload] of [['GET',`/api/messages/conversations/${record}/media`],['POST',`/api/messages/conversations/${record}/calls`,{kind:'video'}]])assert.equal((await app.inject({method,url,headers,payload})).statusCode,403)
 assert.equal(writes.length,0);assert.ok(!queries.some(q=>q.table==='message_attachments'))
})
test('pending conversations cannot send cards or initiate calls',async()=>{
 responder=table=>({data:table==='profiles'?profile:table==='conversations'?{participant_ids:[actor,other],request_status:'pending',requested_by:actor}:['blocked_users','conversation_preferences'].includes(table)?[]:null,error:null})
 assert.equal((await app.inject({method:'POST',url:`/api/messages/conversations/${record}/calls`,headers,payload:{kind:'audio'}})).statusCode,409)
 assert.equal(writes.length,0)
})
test('sender cannot accept own message request',async()=>{
 responder=table=>({data:table==='profiles'?profile:table==='conversations'?{participant_ids:[actor,other],requested_by:actor,request_status:'pending'}:null,error:null})
 assert.equal((await app.inject({method:'PUT',url:`/api/messages/conversations/${record}/request`,headers,payload:{status:'accepted'}})).statusCode,403)
 assert.equal(writes.length,0)
})
test('trial invitations require verified recruiter and future ordered dates',async()=>{
 const payload={recipient_id:other,title:'Trial',location:'Lagos',starts_at:new Date(Date.now()+172800000).toISOString(),expires_at:new Date(Date.now()+86400000).toISOString()}
 assert.equal((await app.inject({method:'POST',url:'/api/messages/invitations',headers,payload})).statusCode,403)
 assert.equal((await app.inject({method:'POST',url:'/api/messages/invitations',headers,payload:{...payload,expires_at:'2020-01-01T00:00:00Z'}})).statusCode,400)
 assert.equal(writes.length,0)
})
test('session revocation is scoped to authenticated user',async()=>{
 responder=table=>({data:table==='profiles'?profile:table==='account_sessions'?{id:record}:null,error:null})
 assert.equal((await app.inject({method:'DELETE',url:`/api/settings/security/sessions/${record}`,headers})).statusCode,200)
 assert.ok(queries.some(q=>q.table==='account_sessions'&&q.method==='eq'&&q.args[0]==='user_id'&&q.args[1]===actor))
})
test('notification preferences validate catalog and ignore no client-supplied owner',async()=>{
 for(const preferences of [[{event:'invented',in_app:true,email:true,push:true}],[{event:'like',in_app:true,email:true,push:true,user_id:other}]])assert.equal((await app.inject({method:'PUT',url:'/api/notifications/preferences',headers,payload:{preferences}})).statusCode,400)
 assert.equal(writes.length,0)
})
test('support ticket details deny other users; creation uses atomic RPC with verified owner',async()=>{
 responder=table=>({data:table==='profiles'?profile:table==='support_tickets'?{id:record,user_id:other}:null,error:null})
 assert.equal((await app.inject({url:`/api/support/tickets/${record}`,headers})).statusCode,404)
 rpc=(name,args)=>{assert.equal(name,'create_support_ticket');assert.equal(args.actor,actor);return {data:{id:record},error:null}}
 const result=await app.inject({method:'POST',url:'/api/support/tickets',headers,payload:{category:'bug',subject:'Video issue',message:'Video does not play'}});assert.equal(result.statusCode,200,result.body)
})
test('billing rejects forged and stale webhook signatures, accepts signed ignored events',async()=>{
 const now=Date.now(),raw=Buffer.from(JSON.stringify({id:'evt_test',type:'ignored.event',created:Math.floor(now/1000),data:{object:{id:'object'}}})),t=Math.floor(now/1000)
 const sig=createHmac('sha256','whsec_test').update(`${t}.`).update(raw).digest('hex')
 assert.equal(verifyStripeSignature(raw,`t=${t},v1=${sig}`,'whsec_test',now),true)
 assert.equal(verifyStripeSignature(Buffer.from('{}'),`t=${t},v1=${sig}`,'whsec_test',now),false)
 assert.equal(verifyStripeSignature(raw,`t=${t},v1=${sig}`,'whsec_test',now+301000),false)
 assert.equal((await app.inject({method:'POST',url:'/api/billing/webhook',headers:{'content-type':'application/json','stripe-signature':'bad'},payload:raw})).statusCode,400)
 const res=await app.inject({method:'POST',url:'/api/billing/webhook',headers:{'content-type':'application/json','stripe-signature':`t=${t},v1=${sig}`},payload:raw});assert.equal(res.statusCode,200,res.body)
 assert.equal(writes.length,0)
})
test('checkout has no caller-controlled prices or redirect URLs and unavailable plans return 503',async()=>{
 assert.equal((await app.inject({method:'POST',url:'/api/billing/checkout',headers,payload:{plan:'player_pro',request_id:record,price:'price_fake'}})).statusCode,400)
 assert.equal((await app.inject({method:'POST',url:'/api/billing/checkout',headers,payload:{plan:'player_pro',request_id:record}})).statusCode,503)
})
test('jobs require dedicated secret rather than normal user token',async()=>{
 assert.equal((await app.inject({method:'POST',url:'/api/jobs/notifications',headers})).statusCode,401)
})

test('MFA enforcement requires a verified second factor before protected APIs',()=>{
 const {enforceMfa}=require('../dist/services/account-security.service')
 const token=aal=>`header.${Buffer.from(JSON.stringify({aal})).toString('base64url')}.verified-signature`
 const user={factors:[{status:'verified'}]}
 assert.throws(()=>enforceMfa(token('aal1'),user,{method:'GET',routeOptions:{url:'/api/feed'}}),/MFA verification required/)
 assert.doesNotThrow(()=>enforceMfa(token('aal2'),user,{method:'GET',routeOptions:{url:'/api/feed'}}))
 assert.doesNotThrow(()=>enforceMfa(token('aal1'),user,{method:'POST',routeOptions:{url:'/api/settings/security/mfa/:id/challenge'}}))
 assert.throws(()=>enforceMfa(token('aal1'),user,{method:'DELETE',routeOptions:{url:'/api/settings/security/mfa/:id'}}),/MFA verification required/)
})
test('revoked device session fails authentication even after token refresh',async()=>{
 const {checkSession}=require('../dist/services/account-security.service')
 const token=`header.${Buffer.from(JSON.stringify({session_id:record})).toString('base64url')}.verified-signature`
 rpc=(name,args)=>{assert.equal(name,'touch_account_session');assert.equal(args.session,record);assert.equal(args.actor,actor);return {data:false,error:null}}
 await assert.rejects(checkSession(token,actor,'Chromium'),/signed out/)
})
test('country filters tolerate malformed account locations without crashing',async()=>{
 responder=table=>({data:table==='user_settings'?{show_global_content:false}:table==='profiles'?[{id:actor,country:'Nigeria'},{id:other,country:'??'}]:[],error:null})
 assert.deepEqual(await filterContent(actor,[{id:record,author_id:other,content:'Training'}]),[])
})
test('shared media index scopes rows to the authorized conversation',async()=>{
 responder=table=>({data:table==='profiles'?profile:table==='conversations'?{participant_ids:[actor,other]}:[],error:null})
 const result=await app.inject({url:`/api/messages/conversations/${record}/media`,headers})
 assert.equal(result.statusCode,200,result.body)
 assert.ok(queries.some(q=>q.table==='message_attachments'&&q.method==='eq'&&q.args[0]==='message.conversation_id'&&q.args[1]===record))
})
test('conversation export checks membership rather than trusting caller-supplied IDs',async()=>{
 responder=table=>({data:table==='profiles'?profile:[],error:null})
 const res=await app.inject({url:'/api/account-data/export/conversation_messages',headers})
 assert.equal(res.statusCode,200,res.body)
 assert.ok(queries.some(q=>q.table==='messages'&&q.method==='contains'&&q.args[0]==='conversation.participant_ids'&&q.args[1][0]===actor))
})
