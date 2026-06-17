export const GATEWAY_UI_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Oracle Web API</title>
<style>
:root{color-scheme:dark;--bg:#090c12;--panel:#111722;--line:#263145;--text:#eef3fa;--muted:#91a0b6;--accent:#79a8ff}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#17223a 0,#090c12 45%);font:15px system-ui;color:var(--text)}
main{max-width:920px;margin:0 auto;padding:48px 20px}.brand{display:flex;gap:12px;align-items:center;margin-bottom:26px}.orb{width:36px;height:36px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#d9e7ff,#6b9fff 35%,#273552 70%);box-shadow:0 0 32px #6b9fff88}
h1{font-size:24px;margin:0}.sub{color:var(--muted);margin-top:4px}.panel{background:#111722dd;border:1px solid var(--line);border-radius:16px;padding:20px;box-shadow:0 20px 60px #0008}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.field{display:flex;flex-direction:column;gap:7px}label{color:var(--muted);font-size:13px}
select,textarea,input,button{font:inherit;color:var(--text);background:#0b1019;border:1px solid var(--line);border-radius:10px;padding:11px}
textarea{width:100%;min-height:180px;resize:vertical;margin-top:16px}button{background:linear-gradient(135deg,#5d8fe9,#805fe9);border:0;font-weight:700;cursor:pointer;padding:12px 20px}
button:disabled{opacity:.45;cursor:wait}.actions{display:flex;align-items:center;gap:14px;margin-top:14px}.status{color:var(--muted)}pre{white-space:pre-wrap;word-break:break-word;background:#080b11;border:1px solid var(--line);padding:18px;border-radius:12px;min-height:90px}
.artifacts{display:flex;flex-wrap:wrap;gap:10px}.artifacts button{color:var(--text);padding:9px 13px}@media(max-width:650px){.grid{grid-template-columns:1fr}}
</style></head>
<body><main><div class="brand"><div class="orb"></div><div><h1>Oracle Web API</h1><div class="sub">ChatGPT + Gemini browser automation</div></div></div>
<section class="panel"><div class="grid">
<div class="field"><label>服务商</label><select id="provider"><option value="chatgpt">ChatGPT</option><option value="gemini">Gemini</option></select></div>
<div class="field"><label>功能</label><select id="feature"><option value="chat">聊天</option><option value="research">Deep Research</option><option value="image">图片生成</option></select></div>
<div class="field"><label>模型</label><select id="model"></select></div></div>
<div class="field" style="margin-top:12px"><label>API Token（如服务启用鉴权）</label><input id="token" type="password" placeholder="可留空"></div>
<textarea id="prompt" placeholder="输入 prompt..."></textarea>
<div class="actions"><button id="run">开始任务</button><span class="status" id="status">就绪</span></div></section>
<section><h3>输出</h3><pre id="output">等待任务...</pre><div class="artifacts" id="artifacts"></div></section>
</main><script>
const $=id=>document.getElementById(id), provider=$('provider'), feature=$('feature'), model=$('model'), run=$('run'), status=$('status'), output=$('output'), artifacts=$('artifacts'), token=$('token');
const injectedToken=new URLSearchParams(location.hash.slice(1)).get('token');if(injectedToken){localStorage.oracleToken=injectedToken;history.replaceState(null,'',location.pathname+location.search)}
token.value=localStorage.oracleToken||'';token.oninput=()=>localStorage.oracleToken=token.value.trim();
const modelNames={fast:'快速档（自动匹配）',thinking:'思考档（自动匹配）'},models={chatgpt:['fast','thinking'],gemini:['fast','thinking']};
function syncModels(){model.innerHTML=models[provider.value].map(v=>'<option value="'+v+'">'+modelNames[v]+'</option>').join('')}
async function syncCapabilities(){try{const r=await fetch('/api/capabilities');if(!r.ok)return;const j=await r.json();for(const item of j.providers||[]){if(models[item.id]&&Array.isArray(item.models))models[item.id]=item.models.filter(v=>modelNames[v])}syncModels()}catch{}}
provider.onchange=syncModels;syncModels();syncCapabilities();
run.onclick=async()=>{const prompt=$('prompt').value.trim();if(!prompt)return;run.disabled=true;output.textContent='';artifacts.innerHTML='';status.textContent='提交中...';
try{const r=await fetch('/api/jobs',{method:'POST',headers:{'content-type':'application/json',...(localStorage.oracleToken?{authorization:'Bearer '+localStorage.oracleToken}:{})},body:JSON.stringify({provider:provider.value,feature:feature.value,model:model.value,prompt})});
const j=await r.json();if(!r.ok)throw new Error(j.error||'提交失败');poll(j.id)}catch(e){status.textContent='失败';output.textContent=e.message;run.disabled=false}};
async function poll(id){try{const r=await fetch('/api/jobs/'+id,{headers:localStorage.oracleToken?{authorization:'Bearer '+localStorage.oracleToken}:{}});const j=await r.json();status.textContent=j.status+(j.logs?.length?' · '+j.logs[j.logs.length-1]:'');
if(j.status==='completed'){output.textContent=j.output||'(无文本输出)';renderArtifacts(j.artifacts||[]);run.disabled=false;return}
if(j.status==='failed'){output.textContent=j.error||'任务失败';run.disabled=false;return}setTimeout(()=>poll(id),2000)}catch(e){output.textContent=e.message;run.disabled=false}}
function renderArtifacts(items){artifacts.innerHTML='';for(const item of items){const button=document.createElement('button');button.textContent='打开 '+item.name;button.onclick=()=>openArtifact(item);artifacts.appendChild(button)}}
async function openArtifact(item){try{const r=await fetch(item.url,{headers:localStorage.oracleToken?{authorization:'Bearer '+localStorage.oracleToken}:{}});if(!r.ok)throw new Error('附件下载失败');const url=URL.createObjectURL(await r.blob());window.open(url,'_blank');setTimeout(()=>URL.revokeObjectURL(url),60000)}catch(e){output.textContent=e.message}}
</script></body></html>`;
