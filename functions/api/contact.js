export async function onRequestPost({ request, env }) {
  const form = await request.formData();
  if (form.get("bot-field")) return new Response("OK",{status:200});
  const data={};
  for(const f of ["first_name","last_name","email","subject","message"]) data[f]=String(form.get(f)||"").trim().slice(0,2000);
  for(const f of ["first_name","email","subject","message"]) if(!data[f]) return new Response("Missing "+f,{status:400});
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) return new Response("Invalid email",{status:400});
  if(env.TURNSTILE_SECRET_KEY){
    const v=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:form.get("cf-turnstile-response")||""})}).then(r=>r.json()).catch(()=>({success:false}));
    if(!v.success) return new Response("Verification failed: "+JSON.stringify(v["error-codes"]||[]),{status:400});
  }
  await env.CONTACT_DB.prepare(`CREATE TABLE IF NOT EXISTS teejaye_contact (
    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL,
    first_name TEXT, last_name TEXT, email TEXT, subject TEXT, message TEXT, email_status TEXT)`).run();
  const created=new Date().toISOString();
  await env.CONTACT_DB.prepare("INSERT INTO teejaye_contact (created_at,first_name,last_name,email,subject,message) VALUES (?,?,?,?,?,?)")
    .bind(created,data.first_name,data.last_name,data.email,data.subject,data.message).run();
  if(env.CF_EMAIL_API_TOKEN && env.NOTIFY_EMAIL){
    const text=["New Teejaye Deloach contact submission","",`Name: ${data.first_name} ${data.last_name}`.trim(),`Email: ${data.email}`,`Subject: ${data.subject}`,"",data.message].join("\n");
    const res=await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`,{method:"POST",headers:{"Authorization":`Bearer ${env.CF_EMAIL_API_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify({from:env.EMAIL_FROM,to:env.NOTIFY_EMAIL,subject:`Contact: ${data.subject}`,text})}).catch(e=>({status:0,text:async()=>String(e)}));
    const body=(await res.text()).slice(0,500);
    await env.CONTACT_DB.prepare("UPDATE teejaye_contact SET email_status=? WHERE created_at=?").bind(res.status+" "+body,created).run();
  }
  return new Response("OK",{status:200});
}
