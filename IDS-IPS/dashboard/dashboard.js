
let ENDPOINTS = {
    events: '/events',    
    blacklist: '/blacklist',
    unban: '/unban'
};


const POLL = { eventsMs: 2000, blacklistMs: 4000 };

let eventsData = [];
let blacklistData = [];
let paused = false;              
let filterType = 'all';         
let filterIP = null;           
let terminalInterval = null;
let lastCriticalTimestamp = 0;  
let filterText = '';

let timeChart, ipChart, typeChart;

const alertSound = document.getElementById('alert-sound');
let soundEnabled = false;

function initCharts() {
    const timeCtx = document.getElementById('timeChart').getContext('2d');
    const ipCtx = document.getElementById('ipChart').getContext('2d');
    const typeCtx = document.getElementById('typeChart').getContext('2d');

    timeChart = new Chart(timeCtx, {
        type: 'line',
        data: { labels: [], datasets: [{ label: 'Attacks', data: [], borderColor: 'rgba(110,155,255,0.9)', backgroundColor: 'rgba(110,155,255,0.12)', fill: true, tension:0.28 }] },
        options: { animation: { duration: 600 }, plugins:{legend:{display:false}} }
    });

    ipChart = new Chart(ipCtx, {
        type: 'bar',
        data: { labels: [], datasets: [{ label: 'Top IPs', data: [], backgroundColor: ['#00FFD1','#FF3D81','#6E9BFF','#FFB86B'] }] },
        options: { indexAxis: 'y', animation: { duration: 500 }, plugins:{legend:{display:false}} }
    });

    typeChart = new Chart(typeCtx, {
        type: 'doughnut',
        data: { labels: [], datasets: [{ label: 'Types', data: [], backgroundColor: ['#00ffd1','#6e9bff','#ff3d81','#ffb86b'] }] },
        options: { animation: { duration: 600 }, plugins:{legend:{position:'bottom'}} }
    });
}

function hookChartInteractions(){
    try{
        const ipCanvas = ipChart.canvas;
        ipCanvas.style.cursor = 'pointer';
        ipCanvas.addEventListener('click', (evt)=>{
            const points = ipChart.getElementsAtEventForMode(evt, 'nearest', {intersect:true}, true);
            if (!points || points.length===0) return;
            const idx = points[0].index; const ip = ipChart.data.labels[idx];
            if (!ip) return;

            if (filterIP === ip){ filterIP = null; } else { filterIP = ip; filterType = 'all'; document.getElementById('type-filter').value = 'all'; }
            renderAlerts(eventsData); updateChartsFromEvents(eventsData); transientHighlight('#ipChart'); updateURL();
        });
    }catch(e){ /* ignore */ }

    try{
        const typeCanvas = typeChart.canvas; typeCanvas.style.cursor = 'pointer';
        typeCanvas.addEventListener('click', (evt)=>{
            const points = typeChart.getElementsAtEventForMode(evt, 'nearest', {intersect:true}, true);
            if (!points || points.length===0) return;
            const idx = points[0].index; const t = typeChart.data.labels[idx];
            if (!t) return;
            if (filterType === t) { filterType = 'all'; document.getElementById('type-filter').value = 'all'; }
            else { filterType = t; document.getElementById('type-filter').value = t; }
            renderAlerts(eventsData); updateChartsFromEvents(eventsData); transientHighlight('#typeChart'); updateURL();
        });
    }catch(e){ }
}


function setPaused(p){
    paused = !!p;
    const btn = document.getElementById('pause-btn');
    if (!btn) return;
    if (paused){ btn.classList.add('active'); btn.textContent = '▶ Resume'; }
    else { btn.classList.remove('active'); btn.textContent = '⏸️ Pause'; }
}

function populateTypeFilter(events){
    const sel = document.getElementById('type-filter'); if (!sel) return;
    const types = new Set(); (events||[]).forEach(e=> types.add(e.type||'unknown'));
    const current = sel.value || 'all';
    sel.innerHTML = '<option value="all">All types</option>' + Array.from(types).map(t=>`<option value="${t}">${t}</option>`).join('');
    if (Array.from(types).length===0) sel.innerHTML = '<option value="all">All types</option>';
    if (current) sel.value = current;
}


function escapeHtml(str){
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"]+/g, function(s){
        return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[s];
    });
}

function highlightHtml(text, query){
    if (!query) return escapeHtml(text);
    const q = String(query).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re = new RegExp(q, 'ig');
    return escapeHtml(text).replace(re, (m)=>`<span class='search-hit'>${escapeHtml(m)}</span>`);
}


function updateURL(){
    const params = new URLSearchParams();
    if (document.body.classList.contains('focus-events')) params.set('focus','events');
    if (document.body.classList.contains('focus-banned')) params.set('focus','banned');
    if (filterText && filterText.trim().length>0) params.set('q', filterText);
    if (filterType && filterType !== 'all') params.set('type', filterType);
    if (filterIP) params.set('ip', filterIP);
    const s = params.toString();
    history.replaceState(null, '', s ? ('?'+s) : window.location.pathname);
}

function initFromURL(){
    try{
        const sp = new URLSearchParams(window.location.search);
        const focus = sp.get('focus');
        const q = sp.get('q');
        const type = sp.get('type');
        const ip = sp.get('ip');

        if (q){ filterText = q; const se = document.getElementById('search-events'); const sb = document.getElementById('search-banned'); if (se) se.value = q; if (sb) sb.value = q; }
        if (type){ filterType = type; const sel = document.getElementById('type-filter'); if (sel) sel.value = type; }
        if (ip){ filterIP = ip; }
        if (focus === 'events') enterFocus('events');
        if (focus === 'banned') enterFocus('banned');
    }catch(e){ console.warn('initFromURL failed', e); }
}


function enterFocus(view){

    document.body.classList.remove('focus-events','focus-banned');
    if (view === 'events'){ document.body.classList.add('focus-events'); }
    if (view === 'banned'){ document.body.classList.add('focus-banned'); }
    addBackButton();
    updateURL();
}

function exitFocus(){
    document.body.classList.remove('focus-events','focus-banned');
    removeBackButton();
    updateURL();
}

function addBackButton(){
    if (document.getElementById('back-btn')) return;
    const b = document.createElement('button'); b.id='back-btn'; b.className='focused-back'; b.innerText='Back';
    b.addEventListener('click', ()=> exitFocus());
    document.body.appendChild(b);
}

function removeBackButton(){
    const b = document.getElementById('back-btn'); if (b) b.remove();
}


function transientHighlight(selector, ms=1600){
    try{
        const el = document.querySelector(selector); if (!el) return;
        el.classList.add('highlighted');
        setTimeout(()=> el.classList.remove('highlighted'), ms);
    }catch(e){ }
}

async function initCompatibilityCheck(){

    try{
        const r = await fetch('/data');
        if (r.ok){
            const j = await r.json();
            if (j && (j.events || j.banned_ips)){

                ENDPOINTS = { combined: '/data', unban: ENDPOINTS.unban };
                console.info('Using combined /data endpoint (detected).');
            }
        }
    }catch(e){ /* no /data - continue */ }
}

function isCritical(ev) {

    if (!ev) return false;
    if ((ev.score || 0) >= 8) return true;
    if ((ev.type || '').toLowerCase().includes('file monitor')) return true;
    return false;
}

function mostRecentByTime(events, limit=24) {
    return (events || []).slice(-limit).reverse();
}
function applyFilters(events){
    let filtered = (events||[]);
    if (filterType && filterType !== 'all') filtered = filtered.filter(ev=> (ev.type||'').toString() === filterType);
    if (filterIP) filtered = filtered.filter(ev => ev.ip === filterIP);
    if (filterText && filterText.trim().length>0){
        const q = filterText.toLowerCase();
        filtered = filtered.filter(ev => ((ev.ip||'')+ ' ' + (ev.type||'') + ' ' + (ev.info||'') + ' ' + (ev.timestamp||'')).toLowerCase().includes(q));
    }
    return filtered;
}
function ipToPoint(ip, w=1, h=1) {
    let hsh = 0;
    for (let i=0;i<ip.length;i++) hsh = ((hsh<<5)-hsh) + ip.charCodeAt(i);
    hsh = Math.abs(hsh);
    const x = (hsh % 1000)/1000;
    const y = ((hsh/1000) % 1000)/1000;
    return [Math.abs(x*w), Math.abs(y*h)];
}


function renderAlerts(events){
    const container = document.getElementById('alerts-list');
    container.innerHTML = ''; 
    populateTypeFilter(events);
    let filtered = applyFilters(events);

    const slice = mostRecentByTime(filtered, 80);
    slice.forEach(ev => {
        const el = document.createElement('div');
        el.className = 'alert-item ' + (isCritical(ev) ? 'alert-crit glow' : 'alert-info');

        const color = isCritical(ev) ? 'linear-gradient(180deg, rgba(255,77,77,0.18), rgba(255,77,77,0.02))' : 'transparent';
        el.style.background = color;

        const hq = filterText && filterText.trim().length>0 ? filterText : (filterIP || '');
        el.innerHTML = `
            <div class="alert-pill" style="background:${isCritical(ev)?'rgba(255,77,77,0.9)':'rgba(0,255,209,0.6)'}"></div>
            <div class='alert-meta'>
                <div class='t'>${highlightHtml(ev.type || 'UNKNOWN', hq)} • ${highlightHtml(ev.ip || '0.0.0.0', hq)}</div>
                <div class='s'>${highlightHtml(ev.timestamp || '', hq)} · ${highlightHtml(ev.info || '', hq)} · score:${ev.score ?? 0}</div>
            </div>
            <div style='margin-left:auto; font-size:12px; color:var(--muted)'>${highlightHtml(ev.severity || '', hq)}</div>
        `;
        if (isCritical(ev)) {
            el.classList.add('glow');
            triggerCriticalFlash(el, ev);
            transientHighlight('#charts-panel'); transientHighlight('#events-panel');
        }

        container.appendChild(el);
    });

    container.scrollTop = 0;
    updateURL();
    startTerminalCycle(filtered);
}

function renderBlacklist(list){
    const container = document.getElementById('banned-list');
    container.innerHTML = '';
    if (!Array.isArray(list) || list.length===0){
        container.innerHTML = '<div class="placeholder">No banned addresses</div>';
        return;
    }
    let shown = list;
    if (filterText && filterText.trim().length>0){
        const q = filterText.toLowerCase(); shown = list.filter(ip => (ip+'').toLowerCase().includes(q));
    }

    shown.forEach(ip => {
        const it = document.createElement('div');
        it.className = 'banned-item';
        it.innerHTML = `<div class='ip'>${highlightHtml(ip, filterText)}</div><div><button class='unban-btn' data-ip='${ip}'>Unban</button></div>`;
        container.appendChild(it);
    });

    updateURL();
    container.querySelectorAll('.unban-btn').forEach(b=>{
        b.addEventListener('click', ()=>{unban(b.dataset.ip)});
    });
}
function updateChartsFromEvents(events){
    const byTime = {};
    const types = {};
    const attackers = {};

    let filtered = (events || []);
    if (filterType && filterType !== 'all') filtered = filtered.filter(ev=> (ev.type||'').toString() === filterType);
    if (filterIP) filtered = filtered.filter(ev => ev.ip === filterIP);

    (filtered).forEach(ev => {
        let key = ev.timestamp ? ev.timestamp.slice(0,16) : 'unknown';
        byTime[key] = (byTime[key]||0)+1;
        types[ev.type || 'unknown'] = (types[ev.type||'unknown']||0)+1;
        attackers[ev.ip||'unknown'] = (attackers[ev.ip||'unknown']||0)+1;
    });

    const tlabels = Object.keys(byTime).sort().slice(-18);
    const tdata = tlabels.map(l => byTime[l]);
    timeChart.data.labels = tlabels; timeChart.data.datasets[0].data = tdata; timeChart.update();
    const ips = Object.entries(attackers).sort((a,b)=>b[1]-a[1]).slice(0,6);
    ipChart.data.labels = ips.map(x=>x[0]); ipChart.data.datasets[0].data = ips.map(x=>x[1]); ipChart.update();
    const tarr = Object.entries(types).sort((a,b)=>b[1]-a[1]);
    typeChart.data.labels = tarr.map(x=>x[0]); typeChart.data.datasets[0].data = tarr.map(x=>x[1]); typeChart.update();
}
let lastCriticalAt = 0;
let audioCtx = null;

function ensureAudio(){
    if (!audioCtx){ try{ audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }catch(e){ audioCtx = null; } }
}

function playTone(freq=220, duration=0.18, type='sine', gainVal=0.12){
    if (!soundEnabled) return;
    ensureAudio(); if (!audioCtx) return;
    const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = gainVal;
    o.connect(g); g.connect(audioCtx.destination);
    o.start();
    g.gain.setTargetAtTime(0.0001, audioCtx.currentTime + duration*0.7, 0.015);
    setTimeout(()=>{ try{ o.stop(); o.disconnect(); g.disconnect(); }catch(e){} }, Math.round(duration*1000)+30);
}

function playSeveritySound(ev){
    if (!soundEnabled) return;
    const score = (ev && ev.score) || 0;
    if (isCritical(ev)) { playTone(520, 0.26, 'sawtooth', 0.16); playTone(780, 0.18, 'sine', 0.08); }
    else if (score >= 6) { playTone(320, 0.22, 'sawtooth', 0.12); }
    else { playTone(180, 0.16, 'sine', 0.08); }
}

function showToast(message, severity='info', timeout=3000){
    const id = 'cg-toast';
    let el = document.getElementById(id);
    if (!el){ el = document.createElement('div'); el.id = id; el.className='cg-toast'; document.body.appendChild(el); }
    el.textContent = message; el.className = 'cg-toast show' + (severity==='crit' ? ' crit' : '');
    clearTimeout(el._t); el._t = setTimeout(()=>{ el.className = 'cg-toast'; }, timeout);
}
function triggerCriticalFlash(el, ev){
    const now = Date.now();
    if (now - lastCriticalAt < 2000) return; 
    lastCriticalAt = now;
    el.classList.add('glow');
    try{ playSeveritySound(ev); }catch(e){}
    el.animate([{boxShadow:'0 0 0 rgba(255,77,77,0.0)'},{boxShadow:'0 0 40px rgba(255,77,77,0.18)'},{boxShadow:'0 0 0 rgba(255,77,77,0)'}],{duration:1500,easing:'ease-out'});

    showToast(`${ev.type || 'ALERT'} • ${ev.ip || '0.0.0.0'}`, isCritical(ev) ? 'crit' : 'info', 2400);
}


document.getElementById('mute-btn')?.addEventListener('click', (evt)=>{
    soundEnabled = !soundEnabled;
    evt.target.textContent = soundEnabled ? '🔊' : '🔈';
});

document.getElementById('pause-btn')?.addEventListener('click', ()=>{
    setPaused(!paused);
});

document.getElementById('type-filter')?.addEventListener('change', (e)=>{
    filterType = e.target.value || 'all';

    renderAlerts(eventsData);
    updateChartsFromEvents(eventsData);
    updateURL();
});


document.getElementById('nav-events')?.addEventListener('click', (e)=>{ e.preventDefault(); enterFocus('events'); document.getElementById('search-events')?.focus(); });
document.getElementById('nav-banned')?.addEventListener('click', (e)=>{ e.preventDefault(); enterFocus('banned'); document.getElementById('search-banned')?.focus(); });


const se = document.getElementById('search-events');
se?.addEventListener('keydown', (ev)=>{ if (ev.key === 'Enter'){ filterText = se.value || ''; renderAlerts(eventsData); updateChartsFromEvents(eventsData); updateURL(); } if (ev.key === 'Escape'){ se.value=''; filterText=''; renderAlerts(eventsData); updateChartsFromEvents(eventsData); updateURL(); } });
document.getElementById('clear-events-search')?.addEventListener('click', ()=>{ document.getElementById('search-events').value=''; filterText=''; renderAlerts(eventsData); updateChartsFromEvents(eventsData); updateURL(); });


const sb = document.getElementById('search-banned');
sb?.addEventListener('keydown', (ev)=>{ if (ev.key === 'Enter'){ filterText = sb.value || ''; renderBlacklist(blacklistData); updateURL(); } if (ev.key === 'Escape'){ sb.value=''; filterText=''; renderBlacklist(blacklistData); updateURL(); } });
document.getElementById('clear-banned-search')?.addEventListener('click', ()=>{ document.getElementById('search-banned').value=''; filterText=''; renderBlacklist(blacklistData); updateURL(); });


async function unban(ip){
    try{
        const res = await fetch(ENDPOINTS.unban, {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ip})});
        const j = await res.json();

        window.alert(j.status || j.error || 'unban result');

        await loadBlacklist();
    }catch(e){ console.error('unban failed', e); }
}

function eventsToCSV(arr){
    const header = ['timestamp','type','ip','info','score','severity'];
    const rows = arr.map(e=>[
        '"'+String(e.timestamp||'')+'"', '"'+String(e.type||'')+'"', '"'+String(e.ip||'')+'"', '"'+String((e.info||'').toString().replace(/"/g,'""'))+'"', String(e.score||''), '"'+String(e.severity||'')+'"'
    ].join(','));
    return header.join(',')+"\n" + rows.join('\n');
}

function downloadText(filename, content){
    const blob = new Blob([content], {type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

async function copyToClipboard(text){
    try{ await navigator.clipboard.writeText(text); return true; }catch(e){ return false; }
}

function exportEventsCSV(){
    const rows = applyFilters(eventsData);
    const csv = eventsToCSV(rows);
    downloadText('events-filtered.csv', csv);
}

async function copyEventsCSV(){
    const rows = applyFilters(eventsData);
    const csv = eventsToCSV(rows);
    const ok = await copyToClipboard(csv);
    if (ok) window.alert('Copied filtered events CSV to clipboard'); else window.alert('Unable to copy to clipboard (browser blocked)');
}

function exportBannedCSV(){
    const shown = (filterText && filterText.trim().length>0) ? (blacklistData||[]).filter(ip=> (ip+'').toLowerCase().includes(filterText.toLowerCase())) : (blacklistData||[]);
    const csv = 'ip\n' + shown.map(x=> '"'+String(x)+'"').join('\n');
    downloadText('banned-filtered.csv', csv);
}

async function copyBannedCSV(){
    const shown = (filterText && filterText.trim().length>0) ? (blacklistData||[]).filter(ip=> (ip+'').toLowerCase().includes(filterText.toLowerCase())) : (blacklistData||[]);
    const csv = 'ip\n' + shown.map(x=> '"'+String(x)+'"').join('\n');
    const ok = await copyToClipboard(csv);
    if (ok) window.alert('Copied banned list CSV to clipboard'); else window.alert('Unable to copy to clipboard (browser blocked)');
}


document.getElementById('export-events')?.addEventListener('click', ()=> exportEventsCSV());
document.getElementById('copy-events')?.addEventListener('click', ()=> copyEventsCSV());
document.getElementById('export-banned')?.addEventListener('click', ()=> exportBannedCSV());
document.getElementById('copy-banned')?.addEventListener('click', ()=> copyBannedCSV());

async function safeFetchJSON(url){
    try{
        const r = await fetch(url); if (!r.ok) throw new Error('bad status');
        return await r.json();
    }catch(e){ console.warn('fetch failed', url, e); return null; }
}

async function loadEvents(){
    let j = null;
    if (ENDPOINTS.combined) {

        const combined = await safeFetchJSON(ENDPOINTS.combined);
        if (combined) { j = combined.events || []; }
    } else {
        j = await safeFetchJSON(ENDPOINTS.events);
    }
    if (!j) return;
    eventsData = j;

    if (paused) return;

    renderAlerts(eventsData);
    updateChartsFromEvents(eventsData);

    updateRadar(eventsData);
}

async function loadBlacklist(){
    if (ENDPOINTS.combined){
        const combined = await safeFetchJSON(ENDPOINTS.combined);
        if (!combined) return;
        blacklistData = combined.banned_ips || combined.banned || [];
        renderBlacklist(blacklistData);
        return;
    }
    const j = await safeFetchJSON(ENDPOINTS.blacklist);
    if (!j) return;
    blacklistData = j.banned_ips || j || [];
    if (!paused) renderBlacklist(blacklistData);
}

const radarCanvas = document.getElementById('radarCanvas');
const radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null;
let radarAngle = 0;

function updateRadar(events){
    if (!radarCtx) return;
    const w = radarCanvas.width; const h = radarCanvas.height;
    radarCtx.clearRect(0,0,w,h);
    radarCtx.fillStyle = '#060912';
    radarCtx.fillRect(0,0,w,h);

    radarCtx.strokeStyle = 'rgba(110,155,255,0.08)'; radarCtx.lineWidth=1;
    const cx = w/2, cy = h/2, minwh = Math.min(w,h), R = minwh*0.38;
    for (let i=1;i<=4;i++){
        radarCtx.beginPath(); radarCtx.arc(cx,cy,(R/4)*i,0,Math.PI*2); radarCtx.stroke();
    }

    radarAngle += 0.02; if (radarAngle>Math.PI*2) radarAngle=0;
    const grd = radarCtx.createLinearGradient(cx,cy, cx+Math.cos(radarAngle)*R, cy+Math.sin(radarAngle)*R);
    grd.addColorStop(0, 'rgba(110,155,255,0.24)'); grd.addColorStop(1, 'rgba(110,155,255,0.03)');
    radarCtx.beginPath(); radarCtx.moveTo(cx,cy);
    radarCtx.arc(cx,cy, R, radarAngle-0.25, radarAngle, false);
    radarCtx.closePath(); radarCtx.fillStyle = grd; radarCtx.fill();

    const attackers = {};
    (events||[]).forEach(e => attackers[e.ip] = (attackers[e.ip]||0)+1);
    const top = Object.entries(attackers).sort((a,b)=>b[1]-a[1]).slice(0,12).map(x=>x[0]);
    top.forEach((ip,idx)=>{
        const p = ipToPoint(ip, R*1.1, R*0.6);
        const x = cx + (p[0]-0.5)*(R*1.6);
        const y = cy + (p[1]-0.5)*(R*1.0);
        radarCtx.beginPath(); radarCtx.fillStyle = 'rgba(255,61,129,0.96)'; radarCtx.arc(x,y, 5 + Math.sin(Date.now()/300 + idx)*1.6,0,Math.PI*2); radarCtx.fill();

        radarCtx.fillStyle = 'rgba(200,220,255,0.18)'; radarCtx.font = '10px monospace'; radarCtx.fillText(ip, x+8, y+3);
    });


    window.requestAnimationFrame(()=>updateRadar(eventsData));
}
let particlesCanvas = null;
let particlesCtx = null;
let particles = [];
let particlesTimeout = null;

function initParticles(){
    particlesCanvas = document.getElementById('particles');
    if (!particlesCanvas) return;
    particlesCtx = particlesCanvas.getContext('2d');
    function resize(){ particlesCanvas.width = window.innerWidth; particlesCanvas.height = window.innerHeight; }
    resize(); window.addEventListener('resize', resize);
    particles = [];
    const count = Math.round((window.innerWidth * window.innerHeight) / 12000);
    for (let i=0;i<count;i++){
        particles.push({
            x: Math.random()*particlesCanvas.width,
            y: Math.random()*particlesCanvas.height,
            vx: (Math.random()-0.5)*0.3,
            vy: (Math.random()-0.5)*0.3,
            r: 1 + Math.random()*5,
            hue: 200 + Math.random()*140,
            alpha: 0.08 + Math.random()*0.36
        });
    }
    if (particlesTimeout) cancelAnimationFrame(particlesTimeout);
    (function step(){
        drawParticles();
        particlesTimeout = requestAnimationFrame(step);
    })();
}

function drawParticles(){
    if (!particlesCtx) return;
    const ctx = particlesCtx; const w = particlesCanvas.width; const h = particlesCanvas.height;
    ctx.clearRect(0,0,w,h);
    particles.forEach(p=>{
        p.x += p.vx; p.y += p.vy;
        if (p.x < -10) p.x = w + 10; if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10; if (p.y > h + 10) p.y = -10;

        const g = ctx.createRadialGradient(p.x,p.y, 0, p.x,p.y, p.r*8);
        g.addColorStop(0, `hsla(${p.hue},80%,72%, ${p.alpha})`);
        g.addColorStop(0.55, `hsla(${(p.hue+40)%360},80%,54%, ${p.alpha*0.45})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x,p.y, p.r*6, 0, Math.PI*2); ctx.fill();
    });
    ctx.lineWidth = 0.6; ctx.strokeStyle = 'rgba(180,200,255,0.04)';
    for (let i=0;i<particles.length;i++){
        for (let j=i+1;j<particles.length;j++){
            const a = particles[i], b = particles[j]; const dx = a.x-b.x, dy = a.y-b.y; const d = Math.sqrt(dx*dx+dy*dy);
            if (d < 120){ ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); }
        }
    }
}

function startTerminalCycle(events){
    const el = document.getElementById('terminal');
    if (!el) return;
    clearInterval(terminalInterval);
    const list = (events||[]).slice(-60).reverse();
    if (list.length===0){ el.innerHTML = '<span class="terminal-line muted">— no activity —</span>'; return; }

    let idx = 0;
    function showNext(){
        const ev = list[idx % list.length];
        const text = `[${ev.timestamp||''}] ${ev.ip||''} ${ev.type||''} — ${ev.info||''}`;
        animateTyping(el, text);
        idx++;
    }
    showNext();
    terminalInterval = setInterval(()=>{ if (!paused) showNext(); }, 4200);
}

async function animateTyping(container, text){
    container.innerHTML = '';
    const line = document.createElement('span'); line.className='terminal-line';
    container.appendChild(line);
    const caret = document.createElement('span'); caret.className='terminal-caret';
    let pos=0; line.textContent='';
    return new Promise(resolve=>{
        const id = setInterval(()=>{
            if (paused) return; 
            line.textContent = text.slice(0,pos);
            pos++; if (pos>text.length){ clearInterval(id); line.appendChild(caret); setTimeout(()=>{ caret.remove(); resolve(); }, 900); }
        }, 24);
    });
}
function boot(){
    initCharts();
  
    initParticles();
    initCompatibilityCheck().then(()=>{
        setPaused(false);
        loadEvents(); loadBlacklist(); updateRadar([]);
        hookChartInteractions();
        setInterval(()=>{ loadEvents(); }, POLL.eventsMs);
        setInterval(()=>{ loadBlacklist(); }, POLL.blacklistMs);
    });
}
document.addEventListener('DOMContentLoaded', ()=>{
    boot();
});
