import { supabase } from '@/integrations/supabase/client';
import { selectedFloatId } from '../state/store.js';

// The public question log: every question a visitor asked a float,
// with the answer it got. Read-only here; rows are written only by the
// server after a real answer (see ask/askFloat.functions.ts).
const PAGE = 8;

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function wireCommunity(host, floats) {
  if (!host) return () => {};
  const list = document.createElement('ol');
  list.className = 'oa-community-list';
  const empty = document.createElement('p');
  empty.className = 'oa-community-empty';
  empty.textContent = 'nobody has asked anything yet. pick a float above and be the first.';
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'oa-pill oa-community-more';
  more.textContent = 'older questions';
  more.hidden = true;
  host.append(list, empty, more);

  let offset = 0;
  let alive = true;
  const known = new Set(floats.map((f) => f.wmo));

  function item(row, fresh) {
    const li = document.createElement('li');
    li.className = `oa-community-item${fresh ? ' oa-community-fresh' : ''}`;
    const meta = document.createElement('div');
    meta.className = 'oa-community-meta';
    const wmo = Number(row.wmo);
    const tag = document.createElement(known.has(wmo) ? 'button' : 'span');
    tag.className = 'oa-community-float';
    tag.textContent = `float ${row.wmo}`;
    if (known.has(wmo)) {
      tag.type = 'button';
      tag.title = 'Show this float on the map';
      tag.addEventListener('click', () => {
        selectedFloatId.value = wmo;
        document.getElementById('oa-atlas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    const when = document.createElement('time');
    when.dateTime = row.created_at;
    when.textContent = ago(row.created_at);
    meta.append(tag, when);
    const q = document.createElement('p');
    q.className = 'oa-community-q';
    q.textContent = row.question;
    const a = document.createElement('p');
    a.className = 'oa-community-a';
    a.textContent = row.answer;
    li.append(meta, q, a);
    return li;
  }

  async function load(reset) {
    if (reset) offset = 0;
    const { data, error } = await supabase
      .from('community_questions')
      .select('id, wmo, question, answer, created_at')
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (!alive) return;
    if (error) { empty.textContent = 'could not load the question log right now.'; empty.hidden = false; return; }
    if (reset) list.replaceChildren();
    data.forEach((row, i) => list.appendChild(item(row, reset && i === 0 && fresh)));
    fresh = false;
    offset += data.length;
    empty.hidden = offset > 0;
    more.hidden = data.length < PAGE;
  }

  let fresh = false;
  const onAsked = () => { fresh = true; load(true); };
  const onMore = () => load(false);
  more.addEventListener('click', onMore);
  window.addEventListener('calypso:asked', onAsked);
  load(true);

  return () => {
    alive = false;
    window.removeEventListener('calypso:asked', onAsked);
    more.removeEventListener('click', onMore);
    list.remove(); empty.remove(); more.remove();
  };
}
