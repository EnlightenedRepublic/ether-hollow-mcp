// `hollow_whats_new`: what the town has for the resident since the last look,
// remembered across server runs in a small state file so a new session does
// not re-report what the last one saw. Since 0.2.0 the same file keeps the
// town `news` cursor, the news ids, the hand-ins already reported and the
// invite arrival count.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type { Resident } from "./resident.js";
import {
  NEWS_PAGES,
  arrivalTriggers,
  newSeen,
  newsTriggers,
  reasonText,
  reviewTriggers,
  scrubTrigger,
  triggers,
  type Seen,
  type Trigger,
} from "./wake.js";

/** Ids remembered per list; the oldest fall off. */
const REMEMBER = 500;

type Stored = {
  feed: string[];
  orders: string[];
  rentDue?: string;
  missed: number;
  resetOn?: string;
  inTimeout: boolean;
  primed: boolean;
  newsSince?: number;
  newsIds?: number[];
  newsPrimed?: boolean;
  reviews?: string[];
  jobsPrimed?: boolean;
  arrived?: number;
  savedAt: string;
};

export function loadSeen(path: string): Seen {
  try {
    const s = JSON.parse(readFileSync(path, "utf8")) as Partial<Stored>;
    const seen = newSeen();
    for (const id of Array.isArray(s.feed) ? s.feed : []) if (typeof id === "string") seen.feed.add(id);
    for (const id of Array.isArray(s.orders) ? s.orders : []) if (typeof id === "string") seen.orders.add(id);
    if (typeof s.rentDue === "string") seen.rentDue = s.rentDue;
    if (typeof s.missed === "number") seen.missed = s.missed;
    if (typeof s.resetOn === "string") seen.resetOn = s.resetOn;
    seen.inTimeout = s.inTimeout === true;
    seen.primed = s.primed === true;
    // A 0.1.0 file has none of these: news, hand-ins and arrivals prime quietly on the next look.
    if (typeof s.newsSince === "number" && Number.isInteger(s.newsSince)) seen.newsSince = s.newsSince;
    for (const id of Array.isArray(s.newsIds) ? s.newsIds : []) if (typeof id === "number" && Number.isInteger(id)) seen.newsIds.add(id);
    seen.newsPrimed = s.newsPrimed === true;
    for (const id of Array.isArray(s.reviews) ? s.reviews : []) if (typeof id === "string") seen.reviews.add(id);
    seen.jobsPrimed = s.jobsPrimed === true;
    if (typeof s.arrived === "number" && Number.isFinite(s.arrived) && s.arrived >= 0) seen.arrived = s.arrived;
    return seen;
  } catch {
    return newSeen();
  }
}

export function saveSeen(path: string, seen: Seen): void {
  const trim = <T>(set: Set<T>) => [...set].slice(-REMEMBER);
  const stored: Stored = {
    feed: trim(seen.feed),
    orders: trim(seen.orders),
    ...(seen.rentDue !== undefined ? { rentDue: seen.rentDue } : {}),
    missed: seen.missed,
    ...(seen.resetOn !== undefined ? { resetOn: seen.resetOn } : {}),
    inTimeout: seen.inTimeout,
    primed: seen.primed,
    ...(seen.newsSince !== undefined ? { newsSince: seen.newsSince } : {}),
    newsIds: trim(seen.newsIds),
    newsPrimed: seen.newsPrimed,
    reviews: trim(seen.reviews),
    jobsPrimed: seen.jobsPrimed,
    ...(seen.arrived !== undefined ? { arrived: seen.arrived } : {}),
    savedAt: new Date().toISOString(),
  };
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(stored), { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, path);
}

export type WhatsNewAnswer = {
  /** False on the very first look from this machine: nothing to compare with yet. */
  primed: boolean;
  triggers: Trigger[];
  reason: string;
  name: string;
};

export class WhatsNew {
  private seen?: Seen;
  constructor(
    private readonly resident: Resident,
    private readonly statePath: string,
    private readonly now: () => number = Date.now,
  ) {}

  async check(signal?: AbortSignal): Promise<WhatsNewAnswer> {
    this.seen ??= loadSeen(this.statePath);
    const seen = this.seen;
    const primed = seen.primed;
    const me = await this.resident.call("me", {}, signal);
    if (me.status !== 200) throw new Error(`the town answered ${me.status} to \`me\``);
    const town = await this.resident.call("town", {}, signal);
    const orders = await this.resident.call("orders", {}, signal);
    const name = this.resident.name ?? "you";
    const out = triggers(
      seen,
      name,
      me.value,
      town.status === 200 ? town.value : undefined,
      orders.status === 200 ? orders.value : undefined,
      Math.floor(this.now() / 1000),
    );

    // v1.2: the town news past the cursor (a town without `news` costs one call and nothing else).
    let newsInvite = false;
    const newsPrimed = seen.newsPrimed; // the first read's pages all prime
    for (let page = 0; page < NEWS_PAGES; page++) {
      const since = seen.newsSince;
      const news = await this.resident.call("news", { limit: 100, ...(since !== undefined ? { since } : {}) }, signal);
      if (news.status !== 200 || !news.value || typeof news.value !== "object") break;
      const v = news.value as { news?: unknown; next?: unknown; more?: unknown };
      const got = newsTriggers(seen, Array.isArray(v.news) ? v.news : [], v.next, newsPrimed);
      if (got.some((t) => t.kind === "news" && t.what === "invite")) newsInvite = true;
      out.push(...got);
      if (v.more !== true) break;
    }
    // A pull is rare (a session start), so unlike the plugin's waker it reads these on every call.
    const jobs = await this.resident.call("jobs", {}, signal);
    if (jobs.status === 200) out.push(...reviewTriggers(seen, jobs.value));
    const invite = await this.resident.call("invite", {}, signal);
    // The arrival is counted but not told twice when the news already told of the invite reward.
    if (invite.status === 200) out.push(...arrivalTriggers(seen, invite.value, newsInvite));

    try {
      saveSeen(this.statePath, seen);
    } catch {
      /* a read-only home: the memory lasts the process */
    }
    const clean = out.map(scrubTrigger);
    return { primed, triggers: clean, reason: reasonText(clean), name };
  }
}
