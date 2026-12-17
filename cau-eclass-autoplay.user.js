// ==UserScript==
// @name         CAU eClass – sequential lecture autoplay (2x)
// @namespace    cau-eclass-autoplay
// @version      1.0
// @description  Plays every LearningX lecture video in the selected courses, in order, at 2x, skipping ones already completed.
// @match        https://eclass3.cau.ac.kr/*
// @match        https://ocs.cau.ac.kr/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // Courses 5–11 on your dashboard (the first 4 are skipped)
  const COURSES = [141833, 141880, 141878, 141839, 141845, 141841, 141851];
  const SPEED = 2;               // the site counts attendance only at ≤ 2x
  const KEY = 'cauAutoplay';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('[autoplay]', ...a);

  /* ───────────── PLAYER FRAME (ocs.cau.ac.kr) ───────────── */
  if (location.host === 'ocs.cau.ac.kr') {
    let active = false;
    window.confirm = () => true;          // auto-accept "resume where you left off?"
    window.alert = m => log('alert:', m);

    window.addEventListener('message', e => {
      if (e.data && e.data.type === 'cau-autoplay' && !active) { active = true; drive(); }
    });

    async function drive() {
      let lastEnd = 0;
      for (;;) {
        // click any start / resume / ok buttons the player shows
        document.querySelectorAll(
          '.vc-front-screen-play-btn, .vc-pctrl-play-pause-btn.vc-pctrl-on-pause, ' +
          '.confirm-ok-btn, .player-restart-btn, [class*="play-btn"], [class*="btn-play"]'
        ).forEach(b => { if (b.offsetParent !== null) b.click(); });

        const v = [...document.querySelectorAll('video')].find(x => x.offsetParent !== null) ||
                  document.querySelector('video');
        if (v) {
          v.muted = true;
          if (v.playbackRate !== SPEED) v.playbackRate = SPEED;
          if (!v.dataset.hooked) {
            v.dataset.hooked = 1;
            v.addEventListener('ratechange', () => { if (v.playbackRate !== SPEED) v.playbackRate = SPEED; });
            v.addEventListener('ended', () => { lastEnd = Date.now(); });
          }
          if (v.paused && !v.ended) v.play().catch(() => {});
        }
        // finished = a video ended and nothing restarted within 8s (handles multi-part videos)
        const playing = [...document.querySelectorAll('video')].some(x => !x.paused && !x.ended);
        if (lastEnd && !playing && Date.now() - lastEnd > 8000) {
          window.top.postMessage({ type: 'cau-ended' }, 'https://eclass3.cau.ac.kr');
          lastEnd = 0;
          active = false;
          return;
        }
        await sleep(2000);
      }
    }
    return;
  }

  /* ───────────── TOP PAGE (eclass3.cau.ac.kr) ───────────── */
  if (window.top !== window) return;   // ignore inner eclass frames

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
  const save = s => localStorage.setItem(KEY, JSON.stringify(s));

  async function buildQueue() {
    const q = [];
    for (const c of COURSES) {
      let url = `/api/v1/courses/${c}/modules?include[]=items&per_page=100`;
      while (url) {
        const r = await fetch(url, { headers: { Accept: 'application/json' } });
        const mods = await r.json();
        mods.sort((a, b) => a.position - b.position).forEach(m =>
          (m.items || []).sort((a, b) => a.position - b.position).forEach(it => {
            if ((it.external_url || '').includes('lecture_attendance'))
              q.push({ url: it.html_url, title: `[${c}] ${m.name} – ${it.title}` });
          }));
        const next = (r.headers.get('Link') || '').match(/<([^>]+)>;\s*rel="next"/);
        url = next ? next[1] : null;
      }
    }
    return q;
  }

  function panel(state) {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:99999;background:#222;color:#fff;' +
      'font:13px sans-serif;padding:10px 12px;border-radius:8px;box-shadow:0 2px 8px #0006;max-width:340px';
    const running = state && state.running;
    d.innerHTML = running
      ? `<b>Autoplay ${SPEED}x</b> – ${state.i + 1}/${state.q.length}<br><small>${state.q[state.i]?.title || ''}</small><br>`
      : `<b>Lecture autoplay</b> (${COURSES.length} courses, ${SPEED}x)<br>`;
    const btn = document.createElement('button');
    btn.textContent = running ? 'Stop' : (state && state.q ? 'Resume' : 'Start');
    btn.style.cssText = 'margin-top:6px;padding:3px 10px;cursor:pointer';
    btn.onclick = async () => {
      if (running) { state.running = false; save(state); location.reload(); return; }
      let s = state;
      if (!s || !s.q || s.i >= s.q.length) {
        btn.textContent = 'Loading…';
        s = { q: await buildQueue(), i: 0 };
      }
      s.running = true; save(s);
      location.href = s.q[s.i].url;
    };
    d.appendChild(btn);
    if (!running && state && state.q) {
      const r = document.createElement('button');
      r.textContent = 'Reset'; r.style.cssText = btn.style.cssText + ';margin-left:6px';
      r.onclick = () => { localStorage.removeItem(KEY); location.reload(); };
      d.appendChild(r);
    }
    document.body.appendChild(d);
  }

  function next(state, why) {
    log('next:', why);
    state.i++;
    if (state.i >= state.q.length) { state.running = false; save(state); alert('All lectures done ✔'); return; }
    save(state);
    location.href = state.q[state.i].url;
  }

  async function runItem(state) {
    // wait for the LearningX frame and the player iframe inside it
    let lx, ocs;
    for (let t = 0; t < 60 && !ocs; t++) {
      await sleep(1000);
      try {
        lx = document.getElementById('tool_content')?.contentDocument;
        ocs = lx && lx.querySelector('iframe[src*="ocs.cau.ac.kr"]');
      } catch {}
      // already completed? skip
      const txt = lx?.body?.innerText || '';
      const m = txt.match(/학습 진행 상태:[^\n]*/);
      if (m && /100%|완료/.test(m[0]) && !/미완료/.test(m[0])) return next(state, 'already complete');
      if (lx && /열람 종료|학습 기간이 아닙니다|열람할 수 없/.test(txt) && !ocs && t > 15) return next(state, 'not viewable');
    }
    if (!ocs) return next(state, 'no player found');

    // fallback timer: runtime / speed + 3 min
    const txt = lx.body.innerText;
    const h = +(txt.match(/(\d+)\s*시간/)?.[1] || 0), mi = +(txt.match(/(\d+)\s*분/)?.[1] || 0),
          s = +(txt.match(/(\d+)\s*초/)?.[1] || 0);
    const limit = ((h * 3600 + mi * 60 + s) / SPEED + 180) * 1000 || 2 * 3600e3;

    let done = false;
    window.addEventListener('message', async e => {
      if (e.origin === 'https://ocs.cau.ac.kr' && e.data?.type === 'cau-ended' && !done) {
        done = true;
        await sleep(6000);                 // give LearningX time to save progress
        next(state, 'ended');
      }
    });
    const ping = setInterval(() => { try { ocs.contentWindow.postMessage({ type: 'cau-autoplay' }, 'https://ocs.cau.ac.kr'); } catch {} }, 3000);
    setTimeout(() => { if (!done) { done = true; clearInterval(ping); next(state, 'timeout'); } }, limit);
  }

  const state = load();
  panel(state);
  if (state && state.running && location.pathname.includes('/modules/items/')) runItem(state);
})();
