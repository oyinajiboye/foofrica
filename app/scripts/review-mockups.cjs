// Local visual review with intercepted API fixtures; no real account mutations.
const puppeteer = require(process.env.PUPPETEER_MODULE || 'puppeteer');
const fs = require('fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const out=path.resolve(__dirname,'../artifacts/mockup-review');
fs.mkdirSync(out,{recursive:true});
const base=process.env.REVIEW_BASE_URL || 'http://127.0.0.1:5173';
const user={id:'user-1',username:'tunde4real',display_name:'Tunde Adebayo',user_type:'player',location:'Lagos, Nigeria',bio:'Left winger from Lagos with strong pace, direct 1v1 ability, and experience playing in youth league competitions.',is_verified:true,follower_count:1200,following_count:284,post_count:3,completion_percent:65,player_profile:{primary_position:'LW',secondary_positions:['RW'],dominant_foot:'right',height_cm:178,weight_kg:72,nationality:'Nigeria',jersey_number:11,playing_style_tags:['Pace','Direct winger','1v1 dribbler'],availability:'open_to_trials',preferred_location:'Lagos / South West',willing_to_relocate:true}};
const other={id:'club-1',username:'mainlandfa',display_name:'Mainland Football Academy',user_type:'club',is_verified:true,location:'Lagos, Nigeria'};
const post={id:'post-1',author:user,author_id:user.id,content:"Quick highlights from today's match. Feeling grateful for the opportunity to showcase my skills!",tags:['Goal','AfricanTalent','LagosLeague'],post_type:'text',likes_count:232,comments_count:548,reposts_count:88,created_at:'2026-09-12T09:00:00Z'};
const messages=[{id:'m1',sender_id:other.id,sender:other,content:'Hi Tunde, we watched your latest highlight. Strong movement from the left side.',created_at:'2026-09-12T09:14:00Z'},{id:'m2',sender_id:user.id,sender:user,content:'Thank you coach. I can send more clips from last weekend’s match.',created_at:'2026-09-12T09:16:00Z',read_at:'2026-09-12T09:17:00Z'},{id:'m3',sender_id:other.id,sender:other,content:"We’d like to invite you for trials this Saturday.",created_at:'2026-09-12T09:20:00Z'}];
function response(path){
 if(path.includes('/messages/conversations?'))return {data:[{id:'conversation-1',other_participant:other,last_message:messages[2].content,unread_count:2}],hasMore:false};
 if(path.includes('/messages/conversations/conversation-1'))return {data:messages,hasMore:false};
 if(path.includes('/presence'))return [];if(path.includes('/preferences'))return {};
 if(path.includes('/feed/me/stats'))return user;if(path.includes('/feed/suggestions'))return [{...other}];
 if(path.includes('/feed/highlights'))return [{...post,video:{title:'Goal vs Rangers Academy'},post_type:'video'},{...post,id:'post-2',author:other,video:{title:'Training session'}}];
 if(path.startsWith('/api/feed'))return {data:[post,{...post,id:'post-2',content:'Big win today for the Academy side. Three goals and a clean sheet.'}],hasMore:false};
 if(path.includes('/comments'))return {data:[{id:'comment-1',author:other,content:'Great movement before the finish. His first touch created the space.',created_at:post.created_at}],hasMore:false};
 if(path.includes('/bookmarks/check'))return {saved:false};
 if(path.includes('/career'))return [{id:'career-1',club_name:'Mainland Football Academy',role:'Winger',start_date:'2024-01-01'}];
 if(path.includes('/stats'))return [{id:'stats-1',season:'2025-26',club_name:'Mainland Football Academy',appearances:18,goals:7,assists:5}];
 if(path.includes('/endorsements'))return [{id:'e1',skill:'pace',endorser:other}];
 if(path.includes('/videos'))return {data:[]};
 if(path.includes('/profiles/') && path.includes('/posts'))return {data:[post]};
 if(path.includes('/profiles/'))return user;
 if(path.includes('/notifications'))return {data:[{id:'n1',type:'comment',actor:other,entity_type:'post',entity_id:post.id,created_at:post.created_at},{id:'n2',type:'follow',actor:other,created_at:post.created_at,read_at:post.created_at}],unread_count:1,hasMore:false};
 if(path.includes('/settings'))return {profile_visibility:'public',who_can_dm:'everyone',show_location:true,show_age:true,notify_likes:true,notify_comments:true,notify_messages:true};
 if(path.includes('/search/profiles') || path.includes('/search/players'))return {data:[user,other]};
 if(path.includes('/search/'))return {data:[]};
 return {data:[]};
}
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH || undefined,headless:true,args:['--no-sandbox']});
 const page=await browser.newPage();const errors=[];const checks=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);
 page.on('request',r=>{const url=r.url(); if(r.method()==='POST' && /\/api\/posts\/[^/]+\/comments$/.test(new URL(url).pathname))return r.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({success:true,data:{id:'new-comment',author:user,content:JSON.parse(r.postData()).content}})}); if(url.includes('/api/'))return r.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'},body:JSON.stringify({success:true,data:response(new URL(url).pathname+new URL(url).search)})}); if(url.startsWith('http') && !url.startsWith(base) && !url.includes('images.unsplash.com')) return r.abort();r.continue();});
 await page.evaluateOnNewDocument(u=>{localStorage.setItem('ff_user',JSON.stringify(u));localStorage.setItem('ff_token','local-visual-review-fixture')},user);
 if (!process.env.SKIP_CAPTURE) for(const width of [1728,390]){
  await page.setViewport({width,height:width===1728?1117:844,deviceScaleFactor:1});
  for(const route of ['welcome','register','login','onboard/identity','onboard/interests','feed','profile','settings','messages','notifications','search?q=Tunde','highlights']){
   await page.goto(base+'/'+route,{waitUntil:'networkidle0'});
   if(route==='messages'){await page.waitForSelector('.message-conversations > button');await page.click('.message-conversations > button');await new Promise(r=>setTimeout(r,300));}
   const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(el=>{const r=el.getBoundingClientRect();return r.width && (r.right>innerWidth+1||r.left < -1)}).slice(0,12).map(el=>el.className)}));
   checks.push({route,width,...info});
   await page.screenshot({path:`${out}/${route.replaceAll('/','-').split('?')[0]}-${width}.png`,fullPage:true});
  }
 }
 const interactions=[];
 const goto=route=>page.goto(base+'/'+route,{waitUntil:'networkidle0'});
 const clickText=async(selector,text)=>{const found=await page.evaluate((selector,text)=>{const el=[...document.querySelectorAll(selector)].find(el=>el.textContent.trim()===text);if(!el)return false;el.click();return true},selector,text);assert.ok(found,`Missing ${selector}: ${text}`);};
 const pause=()=>new Promise(r=>setTimeout(r,350));
 await page.setViewport({width:1728,height:1117});
 await goto('settings');
 for(const key of ['account','profile','privacy','messaging','notifications','verification','discovery','content','security','blocked','data','billing','help','deactivate']){
   await page.click(`.design-settings-nav a[href="/settings?section=${key}"]`);
   assert.equal(await page.$eval('.design-settings-nav [aria-current]',el=>el.getAttribute('href')),`/settings?section=${key}`);
   assert.ok(await page.$eval('.design-settings main',el=>el.innerText.trim().length>20));
   await page.screenshot({path:`${out}/settings-${key}-1728.png`,fullPage:true});
 }
 interactions.push('All 14 settings sections open with the correct active navigation item');
 await goto('settings?section=notifications');
 const before=await page.$eval('section:not([hidden]) .settings-toggle input',el=>el.checked);
 await page.click('section:not([hidden]) .settings-toggle input');await pause();
 assert.notEqual(await page.$eval('section:not([hidden]) .settings-toggle input',el=>el.checked),before);
 interactions.push('Notification preference toggles save and update');
 await goto('settings');await page.$eval('input[name=display_name]',el=>{el.value='Tunde Updated';el.dispatchEvent(new Event('input',{bubbles:true}))});
 await page.click('.settings-account-form button:not([type=reset])');await pause();
 assert.equal(await page.$eval('[role=status]',el=>el.textContent),'Account changes saved.');
 interactions.push('Account form saves supported fields');
 await goto('profile');
 for(const tab of ['Overview','Highlights','Posts','Stats','Career','Endorsements','About']){await clickText('.design-profile .design-tabs button',tab);assert.equal(await page.$eval('.design-profile .design-tabs [aria-pressed=true]',el=>el.textContent),tab);await page.screenshot({path:`${out}/profile-${tab.toLowerCase()}-1728.png`,fullPage:true});}
 await clickText('.design-completion button','Add missing details');
 assert.equal(await page.$eval('#profile-Overview',el=>el.open),true);
 interactions.push('All profile tabs and profile editor work');
 await goto('highlights');await page.click('[aria-label="Like highlight"]');await pause();assert.equal(await page.$eval('[aria-label="Like highlight"]',el=>el.getAttribute('aria-pressed')),'true');
 await page.click('[aria-label="Save highlight"]');await pause();assert.equal(await page.$eval('[aria-label="Save highlight"]',el=>el.getAttribute('aria-pressed')),'true');
 await page.click('[aria-label="Comments"]');await pause();assert.ok(await page.$('.highlight-comments'));
 await page.type('.highlight-comments textarea','Great movement!');await page.click('[aria-label="Send comment"]');await pause();assert.equal(await page.$eval('.highlight-comments textarea',el=>el.value),'');assert.ok(await page.$eval('.highlight-comments-list',el=>el.textContent.includes('Great movement!')));
 await page.screenshot({path:out+'/highlights-comments-1728.png',fullPage:true});
 await page.click('[aria-label="Close comments"]');await page.click('[aria-label="Next highlight"]');assert.equal(await page.$eval('[aria-label="Previous highlight"]',el=>el.disabled),false);
 interactions.push('Highlight likes, saves, comments and next/previous navigation work');
 await goto('messages');await page.click('.message-conversations > button');await pause();
 await page.click('.message-controls summary');await clickText('.message-controls button','Pin conversation');await pause();
 await page.click('.message-controls summary');await page.type('.message-compose textarea','I am available for trials.');await page.click('[aria-label="Send message"]');await pause();assert.equal(await page.$eval('.message-compose textarea',el=>el.value),'');
 await page.setViewport({width:390,height:844});await page.click('.message-back');assert.equal(await page.$eval('.message-inbox',el=>getComputedStyle(el).display),'block');
 interactions.push('Conversation menu, sending and mobile inbox navigation work');
 await goto('notifications');await page.click('.notification-filterbar > label input');assert.equal(await page.$$eval('.design-notification',els=>els.length),1);
 await clickText('.notification-filterbar button','Mentions');assert.equal(await page.$$eval('.design-notification',els=>els.length),0);
 interactions.push('Notification unread and category filters work');
 await goto('feed');await page.click('[aria-label="Account menu"]');assert.ok(await page.$('.design-account-menu'));await page.keyboard.press('Escape');assert.equal(await page.$('.design-account-menu'),null);
 await page.type('.design-header input','Lagos');await page.keyboard.press('Enter');await pause();assert.ok(page.url().includes('/search?q=Lagos'));
 interactions.push('Account menu keyboard dismissal and global search navigation work');
 assert.deepEqual(errors,[]);
 fs.writeFileSync(out+'/interaction-checks.json',JSON.stringify({interactions,errors},null,2));
 console.log(JSON.stringify({interactions,errors},null,2));
 if(!process.env.SKIP_CAPTURE) fs.writeFileSync(out+'/browser-checks.json',JSON.stringify({checks,errors},null,2));
 console.log(JSON.stringify({checks,errors},null,2));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
