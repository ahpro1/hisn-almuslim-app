// Native features for the iOS / Android app (Capacitor). Does nothing in a plain browser.
(function () {
  const Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform() || !window.HISNAPP) return;
  const reg = n => Cap.registerPlugin(n);
  const Geo = reg('Geolocation'), LN = reg('LocalNotifications'), Hap = reg('Haptics'), SB = reg('StatusBar');
  const A = window.HISNAPP;
  const $ = s => document.querySelector(s);
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  // Haptics instead of navigator.vibrate (not supported on iOS)
  window.HISNVIB = p => { const strong = Array.isArray(p); Hap.impact({ style: strong ? 'MEDIUM' : 'LIGHT' }).catch(() => {}); };
  SB.setStyle && SB.setStyle({ style: 'DARK' }).catch(() => {});

  // ---------- location ----------
  async function useGps(manual) {
    try {
      let st = await Geo.checkPermissions();
      if (st.location !== 'granted') st = await Geo.requestPermissions({ permissions: ['location'] });
      if (st.location !== 'granted' && st.coarseLocation !== 'granted') { if (manual) A.toast('لم يُسمح بالوصول للموقع'); return; }
      const pos = await Geo.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 3600000 });
      const la = pos.coords.latitude, lo = pos.coords.longitude;
      let best = A.PR.CITIES[0], bd = 1e9;
      for (const c of A.PR.CITIES) { const d = (c.lat - la) ** 2 + (c.lng - lo) ** 2; if (d < bd) { bd = d; best = c; } }
      const PS = A.PS();
      PS.loc = { n: 'موقعي الحالي', c: 'قرب ' + best.n, lat: +la.toFixed(4), lng: +lo.toFixed(4), tz: A.devTz, m: best.m, gps: 1 };
      if (manual || !PS.mUser) PS.m = best.m;
      A.savePS(); A.refresh();
      if (manual) { document.getElementById('citySheet').classList.remove('open'); A.toast('تم تحديد موقعك'); }
    } catch (e) { if (manual) A.toast('تعذّر تحديد الموقع'); }
  }
  const gb = $('#gpsBtn');
  if (gb) { gb.classList.remove('hidden'); gb.onclick = () => useGps(true); }
  // first launch, or user is on GPS mode: refresh location
  const PS0 = A.PS();
  if (!localStorage.getItem('hisn-gps-asked') || (PS0.loc && PS0.loc.gps)) { localStorage.setItem('hisn-gps-asked', '1'); useGps(false); }
  // remember a manual method choice so GPS refresh keeps it
  document.addEventListener('change', e => { if (e.target.id === 'pm') { A.PS().mUser = 1; A.savePS(); } });

  // ---------- prayer notifications ----------
  const KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  let N = load('hisn-notif', { on: 1 });
  const opt = $('#notifOpt');
  function paintSeg() { document.querySelectorAll('#segNotif button').forEach(b => b.classList.toggle('on', +b.dataset.v === N.on)); }
  if (opt) { opt.classList.remove('hidden'); paintSeg(); }
  $('#segNotif') && ($('#segNotif').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    N.on = +b.dataset.v; store('hisn-notif', N); paintSeg(); await schedule(true);
  });

  let busy = false;
  async function schedule(manual) {
    if (busy) return; busy = true;
    try {
      const pend = await LN.getPending();
      if (pend.notifications && pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
      if (!N.on) { if (manual) A.toast('أُوقفت التنبيهات'); return; }
      let p = await LN.checkPermissions();
      if (p.display !== 'granted') p = await LN.requestPermissions();
      if (p.display !== 'granted') { if (manual) A.toast('لم يُسمح بالإشعارات'); return; }
      try { await LN.createChannel({ id: 'prayer', name: 'أوقات الصلاة', importance: 5, visibility: 1, vibration: true }); } catch (e) {}
      const now = Date.now(), list = [], PS = A.PS();
      for (let d = 0; d < 7; d++) {
        const t = A.dayTimes(d);
        KEYS.forEach((k, i) => {
          const at = t[k];
          if (+at > now + 30000) list.push({
            id: 1000 + d * 10 + i,
            title: 'حان الآن وقت صلاة ' + A.PN[k],
            body: (PS.loc.n || '') + ' · حيّ على الصلاة',
            schedule: { at, allowWhileIdle: true },
            channelId: 'prayer'
          });
        });
      }
      if (list.length) await LN.schedule({ notifications: list });
      if (manual) A.toast('تم تفعيل تنبيهات الصلاة');
    } catch (e) { if (manual) A.toast('تعذّر جدولة التنبيهات'); }
    finally { busy = false; }
  }
  let t;
  addEventListener('hisn-prayer-change', () => { clearTimeout(t); t = setTimeout(() => schedule(false), 800); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(false); });
  setTimeout(() => schedule(false), 1500);
})();
