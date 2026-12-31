// Decisions, newest first: plain ones, the picks that say what an area is built on, and the owner's yes. Assumptions sit below, since
// a decision rests on them.
import { E, arr, str, short, ago, stamp, on, mod, std, builtHref, isNone, newest, at, taskLink, decisionLink, controls, card, table, empty, evidenceList, plural, notSigned, REPLACE, replaceWith, rowId, HINT } from '../lib.js';
import { sourcesCard } from './standards.js';


/** Where a decision stands, when that is more than "in force": replaced, struck with the task that proposed it, waiting, or the lock. */
function standing(S, d) {
  if (d.superseded) return d.replaced_by ? `replaced by ${E(d.replaced_by)}` : d.proposed ? `proposed in ${taskLink(S, d.proposed)}, which did not pass` : 'superseded';
  if (d.instead && !d.superseded) return `proposed instead of ${decisionLink(d.instead)}`;
  if (d.proposed) return `proposed in ${taskLink(S, d.proposed)}, waiting for a grade`;
  return d.id && std(S).lock?.id === d.id ? 'locked the project' : '';
}

const named = (d) => `${str(arr(d.areas)[0])}: ${isNone(d.pick) ? 'no tool needed' : str(d.pick)}`;

/** What it says: a pick names its area and tool, what it was chosen over, and the owner's yes or that it waits for one; a yes names
 *  what it approves and the picks it covers now; the rest is the sentence. The yes is the owner's: whoever typed it recorded it. */
function said(S, d) {
  const areas = arr(d.areas), small = (x) => (x ? `<div class="small">${x}</div>` : '');
  if (d.pick) {
    const yes = d.approved ? `${d.approved.whole ? 'the owner said yes' : `the owner's yes is ${decisionLink(d.approved.id)}`}${d.approved.who ? `, recorded by ${E(d.approved.who)}` : ''}` : !d.superseded && !d.proposed && !isNone(d.pick) ? 'waits for the owner\'s yes' : '';
    return `${on(S, 'standards') ? `<a href="${E(builtHref(areas[0]))}"><b>${E(named(d))}</b></a>` : `<b>${E(named(d))}</b>`}<div>${E(d.text)}</div>${small(arr(d.over).length ? `over ${E(arr(d.over).map((o) => `${str(o?.name)}: ${str(o?.why)}`).join('; '))}` : '')}${small(yes)}`;
  }
  if (arr(d.approves).length) {
    const bound = arr(S.decisions).filter((p) => p?.pick && p.approved?.id === d.id);
    const covers = bound.map((p) => small(E(p.superseded ? `covered ${named(p)}, since replaced${p.replaced_by ? ` by ${str(p.replaced_by)}` : ''}` : `covers ${named(p)}`))).join('');
    return `<b>yes to ${E(arr(d.approves).join(', '))}</b><div>${E(d.text)}</div>${covers || (d.superseded ? '' : small('covers nothing in force'))}`;
  }
  return `${E(d.text)}${areas.length ? `<div class="small">for ${E(areas.map((a) => (a === 'all' ? 'every task' : a)).join(', '))}</div>` : ''}`;
}

function assumptions(S, ui) {
  const list = newest(mod(S, 'knowledge').assumptions);
  const rows = list.map((a) => `<tr class="${a.superseded ? 'superseded' : a.id === ui.open ? 'on' : ''}"${at(a.id, ui.open)}><td>${rowId('decisions', a.id, ui)}${a.superseded ? `<div class="small">${a.replaced_by ? `replaced by ${E(a.replaced_by)}` : 'superseded'}</div>` : ''}</td><td class="wrap">${E(a.text)}${a.superseded ? '' : replaceWith(ui, a.id, REPLACE.assumption(S, a))}</td><td class="small">${E(a.scope ?? '')}</td><td class="small nw" title="${E(stamp(a.ts))}">${E(ago(a.ts, ui.now))}</td></tr>`);
  return card('Assumptions', rows.length ? table(['ID', 'What the results depend on', 'Scope', 'When'], rows) : empty('No assumptions recorded yet. Record one with', HINT.assumption));
}

export default function decisions(S, ui) {
  const list = [...arr(S.decisions)].filter(Boolean).sort((a, b) => str(b.ts).localeCompare(str(a.ts)));
  const ruled = list.some((d) => d.rule);      // most projects never turn a rule by decision, and then there is no column for it
  const rows = list.map((d) => {
    const ev = evidenceList(d.evidence).join(', '), state = [standing(S, d), notSigned(d)].filter(Boolean).join(' · ');
    const theirs = d.signed === true || Boolean(d.rule || d.approved) || arr(d.approves).length > 0 || std(S).lock?.id === d.id;
    const redo = d.superseded || d.proposed ? '' : replaceWith(ui, d.id, REPLACE.decision(S, d), theirs, S);
    return `<tr class="${[d.superseded ? 'superseded' : '', d.id === ui.open ? 'on' : ''].filter(Boolean).join(' ')}"${at(d.id, ui.open)}><td>${rowId('decisions', d.id, ui)}${state ? `<div class="small">${state}</div>` : ''}</td><td class="wrap main">${said(S, d)}${redo}</td>${ruled ? `<td class="small">${d.rule ? `${E(d.rule)}${d.mode ? ` → <b>${E(d.mode)}</b>` : ''}` : '—'}</td>` : ''}<td class="small wrap" title="${E(ev)}">${E(short(ev, 70)) || '—'}</td><td class="small">${E(d.who ?? '')}</td><td class="small nw" title="${E(stamp(d.ts))}">${E(ago(d.ts, ui.now))}</td></tr>`;
  });
  // With standards off there is no page for what the project is built on, so the sources it kept show here.
  const sources = on(S, 'sources') && !on(S, 'standards') ? sourcesCard(S, ui, 'Sources', arr(mod(S, 'sources').items)) : '';
  return controls(list.length ? plural(list.length, 'decision') : '')
    + `<div class="stack">${card('', rows.length ? table(['ID', 'Decision', ...(ruled ? ['Rule'] : []), 'Evidence', 'By', 'When'], rows) : empty('No decisions yet. Record one with', HINT.decision))}${on(S, 'knowledge') ? assumptions(S, ui) : ''}${sources}</div>`;
}
