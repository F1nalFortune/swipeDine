import type { Dinner, Friend, State } from './types';

// Where you and a friend are in making a plan. The chat and the friends list both use this.
export type Plan =
  | { step: 'none' } // no matches yet
  | { step: 'choose'; count: number } // matches, but you haven't picked a favorite
  | { step: 'theirs'; pick: number } // they picked, you haven't
  | { step: 'waiting'; pick: number } // you picked, they haven't
  | { step: 'differ'; mine: number; theirs: number }
  | { step: 'time'; pick: number } // same pick, so choose a time
  | { step: 'asked'; pick: number; when: string } // you suggested a time
  | { step: 'answer'; pick: number; when: string } // they suggested a time
  | { step: 'set'; dinner: Dinner };

export function planWith(f: Friend, state: State): Plan {
  const { myPick: mine, theirPick: theirs, time } = f;
  if (mine !== null && mine === theirs) {
    if (!time) return { step: 'time', pick: mine };
    return { step: time.mine ? 'asked' : 'answer', pick: mine, when: time.when };
  }
  if (mine !== null && theirs !== null) return { step: 'differ', mine, theirs };
  if (theirs !== null) return { step: 'theirs', pick: theirs };
  if (mine !== null) return { step: 'waiting', pick: mine };
  const dinner = state.dinners.filter((d) => d.friend === f.id && d.upcoming).sort((a, b) => a.when.localeCompare(b.when))[0];
  if (dinner) return { step: 'set', dinner };
  const count = state.matches.filter((m) => m.friend === f.id).length;
  return count ? { step: 'choose', count } : { step: 'none' };
}

// True when a friend is waiting for you.
export const needsYou = (f: Friend, state: State) => f.unread > 0 || ['theirs', 'answer'].includes(planWith(f, state).step);

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
export const dayName = (d: Date) => {
  const now = new Date(), next = new Date(now);
  next.setDate(now.getDate() + 1);
  return sameDay(d, now) ? 'Today' : sameDay(d, next) ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};
export const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const whenText = (iso: string) => `${dayName(new Date(iso))}, ${clock(new Date(iso))}`;

// The same, for the middle of a sentence: "tomorrow at 7:00 PM".
export const whenSaid = (iso: string) => `${dayName(new Date(iso)).replace(/^To/, 'to')} at ${clock(new Date(iso))}`;

// A few words for the friends list.
export function headline(f: Friend, state: State): string {
  if (f.unread) return f.unread === 1 ? 'New message' : `${f.unread} new messages`;
  const p = planWith(f, state);
  switch (p.step) {
    case 'none': return 'No matches yet';
    case 'choose': return p.count === 1 ? '1 match' : `${p.count} matches`;
    case 'theirs': return 'Picked a favorite';
    case 'waiting': return 'Waiting for their pick';
    case 'differ': return 'You picked different places';
    case 'time': return 'Choose a time';
    case 'asked': return `You suggested ${whenSaid(p.when)}`;
    case 'answer': return `Suggested ${whenSaid(p.when)}`;
    case 'set': return `Dinner ${whenSaid(p.dinner.when)}`;
  }
}
