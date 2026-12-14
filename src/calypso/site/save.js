// Saving a float: the server makes the file (ask/floatFiles.server.ts) from
// Argo's newest data, and the browser puts it in the downloads.

// Hands a file to the browser.
export function keep(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  const url = a.href;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

// The choice of years for a float: all its dives, or one year of them.
export function fillYears(select, f) {
  const first = Number((f.launched ?? f.trajectory[0]?.time ?? f.time).slice(0, 4));
  const last = Number(f.time.slice(0, 4));
  select.replaceChildren(new Option('All dives since deployment', ''));
  for (let y = last; y >= first; y--) select.add(new Option(`Only ${y}`, y));
}

// `say` gets a line about how it's going.
export async function saveFloat(f, type, year, say) {
  say(type === 'pdf' ? 'Reading its dives from Argo and making the report…' : 'Reading its newest dive from Argo…');
  const slow = setTimeout(() => say('Still reading. When Argo is busy this can take a minute…'), 8000);
  const name = `argo-${f.wmo}${year ? `-${year}` : ''}.${type}`;
  const res = await fetch(`/files/${name}?dac=${f.dac}`).catch(() => null);
  clearTimeout(slow);
  if (res?.ok) {
    keep(await res.blob(), `calypso-${name}`);
    say(`Saved calypso-${name}.`);
  } else {
    say({
      404: `This float has no good dives${year ? ` in ${year}` : ''}.`,
      429: 'That’s a lot of downloads at once. Wait a minute and try again.',
    }[res?.status] ?? 'Couldn’t get the data from Argo. Try again in a moment.');
  }
}
