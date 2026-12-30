export type Loc = { town: string; lat: number; lng: number };

// Only pictures we can use commercially. art is our own AI illustration, stored in the app as source. by is who to credit. wide photos fill the top of a card, and focus is where the restaurant is, from 0 (left) to 100.
export type Picture = { url: string; kind: 'photo' | 'logo' | 'art'; by: string | null; link: string | null; wide?: boolean; focus?: number; source?: number };

export type Restaurant = {
  id: number;
  name: string;
  cuisine: string;
  town: string;
  lat: number;
  lng: number;
  price: number | null; // 1 to 4, or null when unknown
  rating: number | null;
  ratingCount: number | null;
  hours: string[] | null; // one line per day, starting with Monday
  sample: string[]; // which of the values above are made up, so the app can say so
  vibe: string | null;
  menu: { name: string; price: number | null }[]; // real items only, from menuBy
  menuBy?: string | null;
  menuUrl?: string | null;
  address: string | null;
  servesAlcohol: boolean | null; // null means unknown
  website: string | null;
  social?: string | null; // their Instagram or Facebook page
  phone?: string | null;
  chain?: boolean; // chains come up less often
  photoUrl: string | null; // the main picture, the same as photos[0]
  photos?: Picture[];
  cover?: string; // which illustration to use when there's no real picture, see covers/backup_covers.py
};

export type Mode = 'me' | 'mid' | 'area';
export type Filters = { mode: Mode; radius: number; max: number; cuisines: string[]; area: Loc | null; friend: string | null };

// photo is a version number that goes up with each new picture, or null for none.
export type Person = { id: string; name: string; username: string; photo: number | null };
export type Friend = Person & {
  loc: Loc;
  unread: number;
  myPick: number | null; // each person picks one favorite restaurant
  theirPick: number | null;
  time: { when: string; mine: boolean } | null; // a time one of you suggested
};

export type Match = { id: string; friend: string; restaurant: number; at: string }; // a place you and one friend both said yes to
export type Dinner = { id: string; friend: string; restaurant: number; when: string; upcoming: boolean };

// text is a message. The others are notes the app adds when something happens.
export type Message = { id: string; mine: boolean; kind: 'text' | 'pick' | 'time' | 'set' | 'cancel'; text: string; when: string | null; at: string };

export type State = {
  me: Person;
  loc: Loc;
  filters: Filters;
  saved: number; // my swipes in the last 24 hours
  friends: Friend[];
  asks: Person[]; // people who asked to be my friend
  sent: Person[]; // people I asked
  matches: Match[];
  dinners: Dinner[];
};

export type User = { id: string; email: string };

// From Google. Shown live with credit, and never saved.
export type LivePhoto = { url: string; author: string; link: string };
export type LiveDetails = { rating: number | null; ratingCount: number | null; price: number | null; hours: string[] | null; link: string | null };

export class LoggedOut extends Error {}

export interface Backend {
  demo: boolean;
  user(): Promise<User | null>;
  signUp(name: string, email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  sendReset(email: string): Promise<void>;
  resetPassword(email: string, code: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
  state(): Promise<State>;
  saveSearch(loc: Loc, filters: Filters): Promise<State>;
  feed(skip: number[]): Promise<number[]>;
  swipe(restaurant: number, liked: boolean): Promise<State>;
  undo(): Promise<State>;
  reset(): Promise<State>;
  saveProfile(name: string, username: string): Promise<State>;
  savePicture(jpeg: string | null): Promise<State>; // base64
  picture(person: Person): Promise<string | null>; // something an <Image> can show
  addFriend(username: string): Promise<State>;
  answerFriend(id: string, ok: boolean): Promise<State>;
  removeFriend(id: string): Promise<State>; // also takes back a request
  blockUser(id: string, report: boolean): Promise<State>;
  pick(friend: string, restaurant: number): Promise<State>;
  suggestTime(friend: string, when: string): Promise<State>;
  acceptTime(friend: string, when: string): Promise<State>;
  cancelDinner(id: string): Promise<State>;
  messages(friend: string): Promise<Message[]>; // also marks them as read
  send(friend: string, text: string): Promise<Message[]>;
  restaurants(ids: number[]): Promise<Restaurant[]>;
  livePhoto(r: Restaurant): Promise<LivePhoto | null>;
  liveDetails(r: Restaurant): Promise<LiveDetails | null>;
  watch(changed: () => void): () => void;
}
