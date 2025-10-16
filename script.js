
    const LS_KEY = 'clf_groups_merged_v1';
    const app = { groups:[], activeGroupId:null, aiMode:false, mockLLM:true };

    const $ = (q)=>document.querySelector(q);
    const uid = (p='id')=> p+Math.random().toString(36).slice(2,9);
    const nowISO = ()=> new Date().toISOString();

    function save(){ localStorage.setItem(LS_KEY, JSON.stringify({groups:app.groups, activeGroupId:app.activeGroupId})); }
    function load(){ const raw = localStorage.getItem(LS_KEY); if(raw){ try{ const d=JSON.parse(raw); app.groups=d.groups||[]; app.activeGroupId=d.activeGroupId|| (app.groups[0]?.id ?? null);}catch(e){console.warn(e)} } if(app.groups.length===0) seed(); }

    function seed(){ const g1={id:uid('g_'), name:'Group_1', participants:['Alex'], messages:[], createdAt:nowISO()}; app.groups=[g1]; app.activeGroupId=g1.id; save(); }

    function render(){ renderGroups(); renderMain(); updateProfile(); }

    function renderGroups(){ const list=$('#groupList'); list.innerHTML=''; app.groups.forEach(g=>{ const el=document.createElement('div'); el.className='group'+(g.id===app.activeGroupId?' active':''); el.role='listitem'; el.innerHTML=`<div class="title">${escapeHTML(g.name)}</div>
      <div class="meta">${g.participants.length} members · ${g.messages.length} msgs</div>
      <div class="actions"><button class="iconbtn del" title="Delete group">🗑️ Delete</button></div>`; el.addEventListener('click',()=>{ app.activeGroupId=g.id; save(); render();}); el.querySelector('.del').addEventListener('click',(e)=>{ e.stopPropagation(); deleteGroup(g.id);}); list.appendChild(el);}); }

    function renderMain(){ const g=activeGroup(); $('#activeGroupTitle').textContent=g?g.name:'No group selected'; $('#participantCount').textContent=g?`${g.participants.length} participants`:'0 participants'; $('#llmStatus').textContent=app.aiMode?(app.mockLLM?'AI: Mock':'AI: Connected'):'Manual'; const chat=$('#chat'); chat.innerHTML=''; if(!g) return; g.messages.forEach(m=> chat.appendChild(renderMsg(m))); chat.scrollTop=chat.scrollHeight; const sb=$('#statusbar'); sb.textContent=g?`${g.messages.length} messages · Created ${new Date(g.createdAt).toLocaleString()}`:''; const counts=countParticipation(g); const top=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]||['—',0]; const pct=Math.round((top[1]/Math.max(1,g.messages.filter(m=>m.role!=='facilitator').length))*100); $('#participationFill').style.width=`${pct}%`; $('#participationText').textContent= top[0]==='—' ? 'No student messages yet' : `${top[0]} speaking share: ${pct}%`; }

    function renderMsg(m){ const wrap=document.createElement('article'); wrap.className='msg'; wrap.setAttribute('aria-label',`${m.who} (${m.role}) said ${m.text}`); wrap.innerHTML=`<div class="avatar">${(m.who||'?')[0]?.toUpperCase()||'?'}</div>
      <div><div class="who"><span class="name">${escapeHTML(m.who)}</span><span class="role">${m.role==='facilitator'?'Facilitator':'Student'}</span></div><div class="content">${linkify(escapeHTML(m.text))}</div></div>
      <div class="meta2">${new Date(m.ts).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</div>`; return wrap; }

    function activeGroup(){ return app.groups.find(g=>g.id===app.activeGroupId)||null; }
    function countParticipation(g){ const map={}; g.messages.forEach(m=>{ if(m.role!=='facilitator') map[m.who]=(map[m.who]||0)+1;}); return map; }

    function pushMsg(groupId,{who,role,text,system=false}){ const g=app.groups.find(x=>x.id===groupId); if(!g) return; g.messages.push({id:uid('m_'), who, role, text, ts:nowISO(), system}); if(who && role==='student' && !g.participants.includes(who)) g.participants.push(who); save(); renderMain(); updateProfile(); }
    function sendMessage(){ const g=activeGroup(); if(!g) return alert('Select a group first'); const who=$('#displayName').value.trim()||'Anon'; const role=$('#role').value; const text=$('#message').value.trim(); if(!text) return; pushMsg(g.id,{who,role,text}); $('#message').value=''; if(app.aiMode) maybeAutoScaffold(g); }

    function maybeAutoScaffold(g){ const studentMsgs=g.messages.filter(m=>m.role!=='facilitator'); if(studentMsgs.length && studentMsgs.length%4===0) injectReflection(); }

    const REFLECTION_PROMPTS=["What assumption underlies your claim? How could we test it quickly?","Which concept from prior learning connects here? Explain the link in one sentence.","What alternative viewpoint might challenge your conclusion? Respond to it briefly.","Where is your evidence weakest? Identify one risk and a mitigation.","If your idea were wrong, what observation would most likely reveal it?","Summarize the last 3 messages into a single question for the team to answer."];
    const GUIDING_QUESTIONS=["Can someone restate the problem in 12 words?","What criteria will we use to judge a good solution?","Which variable matters most here? How might we isolate it?","What data do we need next, and how could we get it quickly?","Who disagrees with the current direction—and why? Try a counterexample.","Can we break this into 3 tasks and assign owners?"];

    function injectReflection(){ const g=activeGroup(); if(!g) return; const recent=g.messages.slice(-6).map(m=>`${m.who}: ${m.text}`).join('\n'); callLLM([{role:'system',content:'You are a concise facilitator. Output a one-sentence reflective prompt.'},{role:'user',content:`Context (last messages):\n${recent}\nReturn only the prompt.`}], pick(REFLECTION_PROMPTS)).then(t=> pushMsg(g.id,{who:'Facilitator',role:'facilitator',text:t})).catch(()=> pushMsg(g.id,{who:'Facilitator',role:'facilitator',text:pick(REFLECTION_PROMPTS)})); }
    function guidingQuestion(){ const g=activeGroup(); if(!g) return; const recent=g.messages.slice(-8).map(m=>`${m.who}: ${m.text}`).join('\n'); callLLM([{role:'system',content:'You guide with one probing question that advances problem solving.'},{role:'user',content:`Recent discussion:\n${recent}\nRespond with one short guiding question only.`}], pick(GUIDING_QUESTIONS)).then(t=> pushMsg(g.id,{who:'Facilitator',role:'facilitator',text:t})).catch(()=> pushMsg(g.id,{who:'Facilitator',role:'facilitator',text:pick(GUIDING_QUESTIONS)})); }
    function summarizeThread(){ const g=activeGroup(); if(!g) return; const text=g.messages.map(m=>`${m.who}(${m.role[0]}): ${m.text}`).join('\n'); callLLM([{role:'system',content:'Summarize as bullet points: claims, evidence, open questions, next steps. 4–6 lines max.'},{role:'user',content:text}], naiveSummarize(text)).then(t=> pushMsg(g.id,{who:'Facilitator',role:'facilitator',text:t})).catch(()=> pushMsg(g.id,{who:'Facilitator',role:'facilitator',text:naiveSummarize(text)})); }

    async function callLLM(messages,fallback){ if(!app.aiMode) throw new Error('AI off'); if(app.mockLLM){ await new Promise(r=>setTimeout(r,300)); return decorate(fallback);} return fallback; }

    const pick=(arr)=> arr[Math.floor(Math.random()*arr.length)];
    const escapeHTML=(s)=> s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
    function linkify(text){ return text.replace(/(https?:\/\/[^\s]+)/g,'<a href="$1" target="_blank" rel="noopener" style="color:var(--accent)">$1<\/a>'); }
    function decorate(s){ let t=s.trim(); if(!/[.!?]$/.test(t)) t+='.'; return t; }
    function naiveSummarize(text){ const lines=text.split('\n').slice(-20); const pts=[]; const claim=lines.find(l=>/I think|I believe|we should|my stance|hypothes/i.test(l)); if(claim) pts.push('Claim: '+claim.replace(/^[^:]+:\s*/,'')); const evidence=lines.find(l=>/because|evidence|data|study|source/i.test(l)); if(evidence) pts.push('Evidence: '+evidence.replace(/^[^:]+:\s*/,'')); const q=lines.find(l=>/\?|unclear|not sure|open/i.test(l)); if(q) pts.push('Open Q: '+q.replace(/^[^:]+:\s*/,'')); if(pts.length<4) pts.push('Next step: identify assumptions and a quick test.'); return '• '+pts.join('\n• ');}    

    function exportTranscript(){ const g=activeGroup(); if(!g) return; const blob=new Blob([JSON.stringify(g,null,2)],{type:'application/json'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`${slug(g.name)}_transcript.json`; a.click(); URL.revokeObjectURL(url);} const slug=(s)=> s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
    function clearChat(){ const g=activeGroup(); if(!g) return; if(!confirm(`Clear chat for ${g.name}?`)) return; g.messages=[]; save(); renderMain(); }

    function deleteGroup(id){ const idx=app.groups.findIndex(x=>x.id===id); if(idx===-1) return; const name=app.groups[idx].name; if(!confirm(`Delete group "${name}"?`)) return; app.groups.splice(idx,1); if(!app.groups.length){ app.activeGroupId=null;} else if(app.activeGroupId===id){ app.activeGroupId=app.groups[0].id;} save(); render(); }

    function openPromptLibrary(){ const dlg=$('#promptDialog'); const box=$('#promptItems'); box.innerHTML=''; ['Explain your reasoning in two steps: assumption → implication.','Pose a counterexample to the last claim.','Connect this to a concept from last week in one sentence.','Propose a quick experiment (2 min) to test your idea.','State one uncertainty and how to reduce it.','Nominate a devil\'s‑advocate and let them respond first.'].forEach(p=>{ const b=document.createElement('button'); b.type='button'; b.textContent=p; b.style.cssText='text-align:left;border-radius:10px;padding:10px;background:#0e1530;border:1px solid var(--border);color:var(--text)'; b.onclick=()=>{$('#message').value=p; dlg.close(); $('#message').focus();}; box.appendChild(b);}); dlg.showModal(); }

    function updateProfile(){ const name=($('#displayName').value||'Anon').trim()||'Anon'; $('#pfName').textContent=name; $('#pfAvatar').textContent=name[0]?.toUpperCase()||'A'; const g=activeGroup(); $('#pfGroup').textContent='Group: '+(g?g.name:'—'); }

    function bindEvents(){ $('#addGroupBtn').onclick=()=>{ const name=$('#newGroupName').value.trim(); if(!name) return; app.groups.push({id:uid('g_'),name,participants:[],messages:[],createdAt:nowISO()}); app.activeGroupId=app.groups[app.groups.length-1].id; $('#newGroupName').value=''; save(); render();}; $('#sendBtn').onclick=sendMessage; $('#message').addEventListener('keydown',e=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); sendMessage(); }}); $('#injectReflectionBtn').onclick=injectReflection; $('#guideQuestionBtn').onclick=guidingQuestion; $('#summarizeBtn').onclick=summarizeThread; $('#exportBtn').onclick=exportTranscript; $('#clearBtn').onclick=clearChat; $('#aiMode').onchange=(e)=>{ app.aiMode=e.target.checked; save(); renderMain();}; $('#promptLibrary').onclick=openPromptLibrary; $('#displayName').addEventListener('input',updateProfile); $('#logoutBtn').onclick=()=> alert('Demo logout triggered — implement your auth here.'); }

    load(); bindEvents(); render();

    // ===== Group Analysis (pie chart + summary + next speaker) =====
function openGroupAnalysis(){
  const g = activeGroup();
  if (!g) { alert('Select a group first'); return; }

  document.getElementById('groupMembers').textContent =
  g.participants && g.participants.length
    ? 'Group Members: ' + g.participants.join(', ')
    : 'Group Members: (not listed)';


  const counts = countParticipation(g); // { name: msgCount } (ignores facilitator)
  const total = Object.values(counts).reduce((a,b)=>a+b,0);

  // Draw pie + legend
  drawPie(counts, total);
  const sorted = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  const stats = sorted.map(([n,c]) => `${n}: ${c} msg${c!==1?'s':''} (${total?Math.round(c/total*100):0}%)`).join('\n');
  document.getElementById('analysisStats').textContent = stats || 'No student messages yet.';

  // Summary (reuse your existing naiveSummarize)
  const text = g.messages.map(m => `${m.who}(${m.role[0]}): ${m.text}`).join('\n');
  document.getElementById('analysisSummary').textContent = naiveSummarize(text);

  // Who should speak next? -> least-active student
  const allNames = Array.from(new Set([...(g.participants||[]), ...g.messages.filter(m=>m.role!=='facilitator').map(m=>m.who)]));
  const ranked = allNames.map(n => ({ name:n, count: counts[n] || 0 })).sort((a,b) => a.count - b.count);
  const suggestion = ranked[0]?.name
    ? `Suggestion: Invite ${ranked[0].name} to share next (currently at ${ranked[0].count} message${ranked[0].count!==1?'s':''}).`
    : 'Suggestion: Encourage an initial response from any student.';
  document.getElementById('nextSpeaker').textContent = suggestion;

  // Legend
  const legendHTML = sorted.map(([n,_c],i) =>
    `<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
       <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${pieColor(i)}"></span>${n}
     </div>`).join('');
  document.getElementById('legend').innerHTML = legendHTML;

  document.getElementById('analysisDialog').showModal();
}

function pieColor(i){
  const palette = ['#22d3ee','#a78bfa','#34d399','#fbbf24','#fb7185','#60a5fa','#f472b6','#f59e0b'];
  return palette[i % palette.length];
}

function drawPie(counts, total){
  const canvas = document.getElementById('pieCanvas');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);

  const entries = Object.entries(counts);
  if (!total || entries.length===0){
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px system-ui';
    ctx.fillText('No student messages yet', 60, canvas.height/2);
    return;
  }

  let start = -Math.PI/2;
  entries.forEach(([_, count], i) => {
    const slice = (count / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(canvas.width/2, canvas.height/2);
    ctx.arc(canvas.width/2, canvas.height/2, 140, start, start + slice);
    ctx.closePath();
    ctx.fillStyle = pieColor(i);
    ctx.fill();
    start += slice;
  });
}

document.getElementById("analysisBtn").onclick = openGroupAnalysis;

