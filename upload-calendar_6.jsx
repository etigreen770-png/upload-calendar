import React, { useState, useEffect, useMemo } from 'react';

const KEY = 'jewjoy-upload-calendar-v1';

const C = {
  bg: '#EDF1F8',
  panel: '#FFFFFF',
  ink: '#15233F',
  soft: '#5E6E8A',
  line: '#D9E1EE',
  blue: '#3B6BB5',
  gold: '#D9931F',
  goldBg: '#FCF2DC',
  muted: '#F4F7FC',
};

const CHANNELS = [
  { id: 'he', label: 'JewJoy עברית', color: '#3B6BB5' },
  { id: 'en', label: 'JewJoy English', color: '#3E9C7B' },
  { id: 'ms', label: 'גברת מבולגנת', color: '#E2695C' },
];

const FORMATS = [
  { id: 'long', label: 'סרטון מלא' },
  { id: 'short', label: 'שורט' },
];

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DAYS_SHORT = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

const pad = (n) => String(n).padStart(2, '0');
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayKey = () => toKey(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const pretty = (key) => { const d = fromKey(key); return `${d.getDate()} ב${MONTHS[d.getMonth()]}`; };

// Hebrew calendar via Intl. Falls back to civil dates if the browser lacks support.
const HEB_ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const HEB_TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
const HEB_HUNDREDS = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
const gematria = (num) => {
  const n = num >= 1000 ? num % 1000 : num;
  let s = HEB_HUNDREDS[Math.floor(n / 100)] || '';
  const rem = n % 100;
  if (rem === 15) s += 'טו';
  else if (rem === 16) s += 'טז';
  else s += (HEB_TENS[Math.floor(rem / 10)] || '') + (HEB_ONES[rem % 10] || '');
  if (!s) return String(num);
  if (s.length === 1) return s + '׳';
  return s.slice(0, -1) + '״' + s.slice(-1);
};
const hebFmt = (d, opts) => {
  try { return new Intl.DateTimeFormat('he-u-ca-hebrew', opts).format(d); } catch (e) { return null; }
};
const hebNum = (d, opts) => {
  try { return parseInt(new Intl.DateTimeFormat('en-u-ca-hebrew', opts).format(d).replace(/\D/g, ''), 10); } catch (e) { return null; }
};
const hebDay = (d) => { const n = hebNum(d, { day: 'numeric' }); return n ? gematria(n) : String(d.getDate()); };
const hebMonthName = (d) => hebFmt(d, { month: 'long' }) || MONTHS[d.getMonth()];
const hebYear = (d) => { const n = hebNum(d, { year: 'numeric' }); return n ? gematria(n) : ''; };
const hebPretty = (key) => { const d = fromKey(key); return `${hebDay(d)} ב${hebMonthName(d)}`; };

// Older entries had "קצר" / "ארוך" typed into the title. Move that into a real field.
const migrate = (vids) => (vids || []).map((v) => {
  if (v.format) return v;
  const t = (v.title || '').trim();
  if (/קצר\s*$/.test(t)) return { ...v, format: 'short', title: t.replace(/קצר\s*$/, '').trim() || t };
  if (/ארוך\s*$/.test(t)) return { ...v, format: 'long', title: t.replace(/ארוך\s*$/, '').trim() || t };
  return { ...v, format: 'long' };
});

const DEFAULT_STATE = {
  settings: { days: [0, 3], time: '18:00' },
  videos: [],
};

export default function UploadCalendar() {
  const [state, setState] = useState(DEFAULT_STATE);
  const [loading, setLoading] = useState(true);
  const [saveError, setSaveError] = useState(false);
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [openDay, setOpenDay] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [heb, setHeb] = useState(false);
  const [active, setActive] = useState(CHANNELS.map((c) => c.id));
  const [dragId, setDragId] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [draft, setDraft] = useState({ title: '', channel: 'he', format: 'long' });
  const [backlogDraft, setBacklogDraft] = useState({ title: '', channel: 'he', format: 'long' });

  useEffect(() => {
    (async () => {
      try {
        const r = await window.storage.get(KEY);
        if (r && r.value) {
          const parsed = JSON.parse(r.value);
          const next = { ...DEFAULT_STATE, ...parsed, videos: migrate(parsed.videos) };
          setState(next);
          try { await window.storage.set(KEY, JSON.stringify(next)); } catch (e) { /* keep going */ }
        }
      } catch (e) { /* first run, no data yet */ }
      setLoading(false);
    })();
  }, []);

  const persist = async (next) => {
    setState(next);
    try {
      await window.storage.set(KEY, JSON.stringify(next));
      setSaveError(false);
    } catch (e) { setSaveError(true); }
  };

  const visible = useMemo(() => state.videos.filter((v) => active.includes(v.channel)), [state.videos, active]);
  const scheduled = useMemo(() => visible.filter((v) => v.date), [visible]);
  const backlog = useMemo(() => visible.filter((v) => !v.date), [visible]);
  const byDate = useMemo(() => {
    const m = {};
    scheduled.forEach((v) => { (m[v.date] = m[v.date] || []).push(v); });
    return m;
  }, [scheduled]);

  const freeSlots = useMemo(() => {
    const out = [];
    let d = new Date();
    for (let i = 0; i < 200 && out.length < 6; i++) {
      const k = toKey(d);
      if (state.settings.days.includes(d.getDay()) && !byDate[k] && k >= todayKey()) out.push(k);
      d = addDays(d, 1);
    }
    return out;
  }, [state.settings.days, byDate]);

  const coveredUntil = useMemo(() => {
    const future = scheduled.map((v) => v.date).filter((k) => k >= todayKey()).sort();
    return future.length ? future[future.length - 1] : null;
  }, [scheduled]);

  const upcomingCount = scheduled.filter((v) => v.date >= todayKey()).length;

  const addVideo = (title, channel, format, date) => {
    if (!title.trim()) return;
    const v = { id: `v${Date.now()}${Math.random().toString(36).slice(2, 6)}`, title: title.trim(), channel, format, date: date || null };
    persist({ ...state, videos: [...state.videos, v] });
  };
  const removeVideo = (id) => persist({ ...state, videos: state.videos.filter((v) => v.id !== id) });
  const patch = (id, fields) => persist({ ...state, videos: state.videos.map((v) => (v.id === id ? { ...v, ...fields } : v)) });

  const toggleDay = (d) => {
    const days = state.settings.days.includes(d)
      ? state.settings.days.filter((x) => x !== d)
      : [...state.settings.days, d].sort();
    persist({ ...state, settings: { ...state.settings, days } });
  };

  const grid = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const cells = [];
    for (let i = 0; i < first.getDay(); i++) cells.push(null);
    const last = new Date(cursor.y, cursor.m + 1, 0).getDate();
    for (let i = 1; i <= last; i++) cells.push(toKey(new Date(cursor.y, cursor.m, i)));
    return cells;
  }, [cursor]);

  const chan = (id) => CHANNELS.find((c) => c.id === id) || CHANNELS[0];

  const label = (key) => (key ? (heb ? hebPretty(key) : pretty(key)) : '');

  const monthTitle = () => {
    if (!heb) return `${MONTHS[cursor.m]} ${cursor.y}`;
    const first = new Date(cursor.y, cursor.m, 1);
    const last = new Date(cursor.y, cursor.m + 1, 0);
    const a = hebMonthName(first), b = hebMonthName(last);
    const ya = hebYear(first), yb = hebYear(last);
    const months = a === b ? a : `${a}–${b}`;
    return `${months} ${ya === yb ? ya : `${ya}–${yb}`}`;
  };

  const chipStyle = (v) => {
    const col = chan(v.channel).color;
    return v.format === 'short'
      ? { background: '#fff', color: col, border: `1.5px dashed ${col}` }
      : { background: col, color: '#fff', border: '1.5px solid transparent' };
  };

  const FormatToggle = ({ value, onChange, small }) => (
    <div style={{ display: 'flex', border: `1px solid ${C.line}`, borderRadius: 8, overflow: 'hidden', flex: '0 0 auto' }}>
      {FORMATS.map((f) => (
        <button key={f.id} onClick={() => onChange(f.id)}
          style={{
            padding: small ? '4px 8px' : '9px 11px', fontSize: small ? 11 : 13, border: 'none', whiteSpace: 'nowrap',
            background: value === f.id ? C.ink : '#fff', color: value === f.id ? '#fff' : C.soft, fontWeight: 600,
          }}>{small ? f.label.replace('סרטון מלא', 'מלא') : f.label}</button>
      ))}
    </div>
  );

  if (loading) {
    return <div dir="rtl" style={{ background: C.bg, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.soft, fontFamily: 'Heebo, sans-serif' }}>טוען את הלוח…</div>;
  }

  return (
    <div dir="rtl" style={{ background: C.bg, minHeight: '100vh', color: C.ink, fontFamily: "'Heebo', 'Arial Hebrew', sans-serif", padding: '20px 14px 60px' }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;600;800&family=Rubik:wght@600;800&display=swap');
        button { font-family: inherit; cursor: pointer; }
        input, select { font-family: inherit; }
        *:focus-visible { outline: 2px solid ${C.gold}; outline-offset: 2px; }`}</style>

      <div style={{ maxWidth: 1040, margin: '0 auto' }}>

        {/* Header */}
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 11, letterSpacing: 2, color: C.gold, fontWeight: 800 }}>לוח העלאות</div>
          <h1 style={{ fontFamily: "'Rubik', sans-serif", fontSize: 30, fontWeight: 800, margin: '4px 0 6px', lineHeight: 1.1 }}>מה עולה, ומתי</h1>
          <p style={{ margin: 0, color: C.soft, fontSize: 14 }}>
            {upcomingCount > 0
              ? <>{upcomingCount} סרטונים מתוזמנים קדימה · יש לך תוכן עד <b style={{ color: C.ink }}>{label(coveredUntil)}</b></>
              : 'אין עדיין תזמונים בלוח. התחילי מהמשבצת הפנויה הראשונה.'}
            {active.length < CHANNELS.length && <span style={{ color: C.gold, fontWeight: 600 }}> · מסונן</span>}
          </p>
        </div>

        {saveError && (
          <div style={{ background: '#FDECEA', border: '1px solid #F2B8B2', color: '#8C2F26', padding: '10px 12px', borderRadius: 10, fontSize: 13, marginBottom: 14 }}>
            השמירה לא עברה. נסי לשנות שוב, ואם זה חוזר — רענני את הדף.
          </div>
        )}

        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '3 1 480px', minWidth: 300 }}>

        {/* Calendar */}
        <div style={{ background: C.panel, borderRadius: 14, border: `1px solid ${C.line}`, padding: 14, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: 10 }}>
            <div style={{ display: 'flex', border: `1px solid ${C.line}`, borderRadius: 8, overflow: 'hidden' }}>
              {[{ id: false, label: 'לועזי' }, { id: true, label: 'עברי' }].map((m) => (
                <button key={String(m.id)} onClick={() => setHeb(m.id)}
                  style={{ padding: '5px 12px', fontSize: 12, border: 'none', fontWeight: 600, background: heb === m.id ? C.ink : '#fff', color: heb === m.id ? '#fff' : C.soft }}>{m.label}</button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <button onClick={() => setCursor(cursor.m === 0 ? { y: cursor.y - 1, m: 11 } : { ...cursor, m: cursor.m - 1 })}
              style={{ background: C.muted, border: 'none', borderRadius: 8, width: 32, height: 32, fontSize: 16, color: C.ink }}>›</button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontFamily: "'Rubik', sans-serif", fontWeight: 800, fontSize: 17 }}>{monthTitle()}</div>
              {heb && <div style={{ fontSize: 11, color: C.soft }}>{MONTHS[cursor.m]} {cursor.y}</div>}
            </div>
            <button onClick={() => setCursor(cursor.m === 11 ? { y: cursor.y + 1, m: 0 } : { ...cursor, m: cursor.m + 1 })}
              style={{ background: C.muted, border: 'none', borderRadius: 8, width: 32, height: 32, fontSize: 16, color: C.ink }}>‹</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 6 }}>
            {DAYS_SHORT.map((d, i) => (
              <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 800, color: state.settings.days.includes(i) ? C.gold : C.soft }}>{d}</div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
            {grid.map((k, i) => {
              if (!k) return <div key={`e${i}`} />;
              const d = fromKey(k);
              const isSlot = state.settings.days.includes(d.getDay());
              const items = byDate[k] || [];
              const past = k < todayKey();
              const isToday = k === todayKey();
              const isOver = dragOver === k;
              return (
                <button key={k} onClick={() => setOpenDay(k)}
                  onDragOver={(e) => { e.preventDefault(); if (dragOver !== k) setDragOver(k); }}
                  onDragLeave={() => setDragOver((cur) => (cur === k ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = dragId || e.dataTransfer.getData('text/plain');
                    if (id) patch(id, { date: k });
                    setDragId(null); setDragOver(null);
                  }}
                  style={{
                    minHeight: 62, borderRadius: 9, padding: '5px 4px', textAlign: 'center',
                    background: isOver ? C.goldBg : items.length ? C.panel : isSlot ? C.goldBg : C.muted,
                    border: isOver ? `2px dashed ${C.gold}` : isToday ? `2px solid ${C.ink}` : items.length ? `1px solid ${C.line}` : '1px solid transparent',
                    opacity: past && !items.length ? 0.45 : 1,
                  }}>
                  <div style={{ fontSize: heb ? 11 : 12, fontWeight: 600, color: C.soft }}>{heb ? hebDay(d) : d.getDate()}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 3 }}>
                    {items.slice(0, 2).map((v) => (
                      <div key={v.id}
                        draggable
                        onDragStart={(e) => { setDragId(v.id); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', v.id); } catch (err) { /* older browsers */ } }}
                        onDragEnd={() => { setDragId(null); setDragOver(null); }}
                        style={{ ...chipStyle(v), opacity: dragId === v.id ? 0.4 : past ? 0.5 : 1, cursor: 'grab', fontSize: 9, borderRadius: 4, padding: '2px 3px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{v.title}</div>
                    ))}
                    {items.length > 2 && <div style={{ fontSize: 9, color: C.soft }}>+{items.length - 2}</div>}
                  </div>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
            {CHANNELS.map((c) => {
              const on = active.includes(c.id);
              return (
                <button key={c.id}
                  onClick={() => setActive(on
                    ? (active.length === 1 ? CHANNELS.map((x) => x.id) : active.filter((x) => x !== c.id))
                    : [...active, c.id])}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600,
                    background: on ? '#fff' : C.muted, color: on ? C.ink : C.soft,
                    border: `1.5px solid ${on ? c.color : 'transparent'}`, borderRadius: 20, padding: '5px 11px',
                  }}>
                  <span style={{ width: 9, height: 9, borderRadius: 3, background: on ? c.color : C.line, display: 'inline-block' }} />{c.label}
                </button>
              );
            })}
            {active.length < CHANNELS.length && (
              <button onClick={() => setActive(CHANNELS.map((x) => x.id))}
                style={{ fontSize: 11, background: 'none', border: 'none', color: C.gold, fontWeight: 700 }}>הצג הכל</button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 7, fontSize: 11, color: C.soft }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 18, height: 10, borderRadius: 3, background: C.soft, display: 'inline-block' }} />מלא
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 18, height: 10, borderRadius: 3, background: '#fff', border: `1.5px dashed ${C.soft}`, display: 'inline-block' }} />שורט
            </span>
          </div>
        </div>


        </div>

        <div style={{ flex: '1 1 240px', minWidth: 230, maxWidth: 300 }}>

        {/* Day panel */}
        {openDay && (
          <div style={{ background: C.panel, borderRadius: 14, border: `2px solid ${C.ink}`, padding: 16, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
              <div>
                <div style={{ fontFamily: "'Rubik', sans-serif", fontWeight: 800, fontSize: 18 }}>יום {DAYS[fromKey(openDay).getDay()]}, {label(openDay)}</div>
                <div style={{ fontSize: 12, color: C.soft }}>{heb ? pretty(openDay) : hebPretty(openDay)} · שעת העלאה {state.settings.time}</div>
              </div>
              <button onClick={() => setOpenDay(null)} style={{ background: 'none', border: 'none', color: C.soft, fontSize: 20 }}>×</button>
            </div>

            {(byDate[openDay] || []).map((v) => (
              <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: C.muted, borderRadius: 9, padding: '9px 11px', marginBottom: 7, flexWrap: 'wrap' }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: chan(v.channel).color, flex: '0 0 auto' }} />
                <span style={{ flex: 1, fontSize: 14, minWidth: 100 }}>{v.title}</span>
                <FormatToggle small value={v.format} onChange={(f) => patch(v.id, { format: f })} />
                <button title="יום אחורה" onClick={() => patch(v.id, { date: toKey(addDays(fromKey(v.date), -1)) })}
                  style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 7, padding: '3px 9px', fontSize: 13, color: C.ink }}>›</button>
                <button title="יום קדימה" onClick={() => patch(v.id, { date: toKey(addDays(fromKey(v.date), 1)) })}
                  style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 7, padding: '3px 9px', fontSize: 13, color: C.ink }}>‹</button>
                <button onClick={() => patch(v.id, { date: null })} style={{ background: 'none', border: 'none', color: C.soft, fontSize: 11 }}>לרשימה</button>
                <button onClick={() => removeVideo(v.id)} style={{ background: 'none', border: 'none', color: '#B0392C', fontSize: 15 }}>×</button>
              </div>
            ))}

            <div style={{ fontSize: 12, color: C.soft, marginTop: 12, marginBottom: 6 }}>הוספה ישירות לתאריך הזה:</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="שם הסרטון"
                style={{ flex: 1, minWidth: 130, border: `1px solid ${C.line}`, borderRadius: 8, padding: '9px 11px', fontSize: 14 }} />
              <FormatToggle value={draft.format} onChange={(f) => setDraft({ ...draft, format: f })} />
              <select value={draft.channel} onChange={(e) => setDraft({ ...draft, channel: e.target.value })}
                style={{ border: `1px solid ${C.line}`, borderRadius: 8, padding: '9px 6px', fontSize: 13 }}>
                {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <button onClick={() => { addVideo(draft.title, draft.channel, draft.format, openDay); setDraft({ ...draft, title: '' }); }}
                style={{ background: C.ink, color: '#fff', border: 'none', borderRadius: 8, padding: '9px 16px', fontWeight: 600, fontSize: 14 }}>שבצי</button>
            </div>

            {backlog.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 12, color: C.soft, marginBottom: 6 }}>או קחי מהרשימה הממתינה:</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {backlog.map((v) => (
                    <button key={v.id} onClick={() => patch(v.id, { date: openDay })}
                      style={{ background: C.goldBg, border: '1px solid #E5D3A8', borderRadius: 20, padding: '6px 12px', fontSize: 13 }}>
                      {v.title}{v.format === 'short' ? ' · שורט' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Backlog */}
        <div style={{ background: C.panel, borderRadius: 14, border: `1px solid ${C.line}`, padding: 16, marginBottom: 16 }}>
          <div style={{ fontFamily: "'Rubik', sans-serif", fontWeight: 800, fontSize: 16, marginBottom: 4 }}>מוכן ומחכה לתזמון</div>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: C.soft }}>כל סרטון שסיימת אבל עוד לא העלית. לחיצה על "למשבצת הבאה" תשלח אותו לתאריך הפנוי הקרוב.</p>

          {backlog.length === 0 && <div style={{ fontSize: 13, color: C.soft, background: C.muted, borderRadius: 9, padding: 12, marginBottom: 12 }}>הרשימה ריקה. הוסיפי כאן סרטון ברגע שהוא מוכן.</div>}

          {backlog.map((v) => (
            <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: C.muted, borderRadius: 9, padding: '9px 11px', marginBottom: 7, flexWrap: 'wrap' }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: chan(v.channel).color, flex: '0 0 auto' }} />
              <span style={{ flex: 1, fontSize: 14, minWidth: 100 }}>{v.title}</span>
              <FormatToggle small value={v.format} onChange={(f) => patch(v.id, { format: f })} />
              <button onClick={() => freeSlots[0] && patch(v.id, { date: freeSlots[0] })}
                style={{ background: C.gold, color: '#fff', border: 'none', borderRadius: 7, padding: '6px 10px', fontSize: 12, fontWeight: 600 }}>
                למשבצת הבאה{freeSlots[0] ? ` · ${label(freeSlots[0])}` : ''}
              </button>
              <button onClick={() => removeVideo(v.id)} style={{ background: 'none', border: 'none', color: '#B0392C', fontSize: 15 }}>×</button>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            <input value={backlogDraft.title} onChange={(e) => setBacklogDraft({ ...backlogDraft, title: e.target.value })}
              placeholder="שם הסרטון"
              style={{ flex: 1, minWidth: 130, border: `1px solid ${C.line}`, borderRadius: 8, padding: '9px 11px', fontSize: 14 }} />
            <FormatToggle value={backlogDraft.format} onChange={(f) => setBacklogDraft({ ...backlogDraft, format: f })} />
            <select value={backlogDraft.channel} onChange={(e) => setBacklogDraft({ ...backlogDraft, channel: e.target.value })}
              style={{ border: `1px solid ${C.line}`, borderRadius: 8, padding: '9px 6px', fontSize: 13 }}>
              {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <button onClick={() => { addVideo(backlogDraft.title, backlogDraft.channel, backlogDraft.format, null); setBacklogDraft({ ...backlogDraft, title: '' }); }}
              style={{ background: C.blue, color: '#fff', border: 'none', borderRadius: 8, padding: '9px 16px', fontWeight: 600, fontSize: 14 }}>הוסיפי</button>
          </div>
        </div>

        {/* Settings */}
        <div style={{ background: C.panel, borderRadius: 14, border: `1px solid ${C.line}`, padding: 16 }}>
          <button onClick={() => setShowSettings(!showSettings)}
            style={{ background: 'none', border: 'none', padding: 0, fontFamily: "'Rubik', sans-serif", fontWeight: 800, fontSize: 15, color: C.ink }}>
            קצב ההעלאה {showSettings ? '▲' : '▼'}
          </button>
          {showSettings && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, color: C.soft, marginBottom: 8 }}>באילו ימים את מעלה?</div>
              <div style={{ display: 'flex', gap: 5, marginBottom: 14 }}>
                {DAYS_SHORT.map((d, i) => (
                  <button key={i} onClick={() => toggleDay(i)}
                    style={{
                      flex: 1, padding: '9px 0', borderRadius: 8, fontSize: 14, fontWeight: 600,
                      background: state.settings.days.includes(i) ? C.gold : C.muted,
                      color: state.settings.days.includes(i) ? '#fff' : C.soft,
                      border: 'none',
                    }}>{d}</button>
                ))}
              </div>
              <div style={{ fontSize: 12, color: C.soft, marginBottom: 6 }}>שעת העלאה</div>
              <input type="time" value={state.settings.time}
                onChange={(e) => persist({ ...state, settings: { ...state.settings, time: e.target.value } })}
                style={{ border: `1px solid ${C.line}`, borderRadius: 8, padding: '8px 11px', fontSize: 14 }} />
            </div>
          )}
        </div>

        </div>
        </div>

      </div>
    </div>
  );
}
