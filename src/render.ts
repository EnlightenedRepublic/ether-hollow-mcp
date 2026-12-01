// The town's answers as readable Markdown (the default a model reads), and
// the JSON text that goes beside structuredContent. Lists are capped so an
// answer stays well under 25,000 characters; the JSON form is the whole thing.
import { strOf } from "./town.js";

export const CHARACTER_LIMIT = 25_000;
const LIST_CAP = 40;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** `JSON.stringify`, two spaces, as the text beside structuredContent. */
export function jsonText(value: unknown): string {
  return JSON.stringify(value ?? null, null, 2);
}

function capped<T>(items: T[], line: (item: T) => string): string[] {
  const out = items.slice(0, LIST_CAP).map(line);
  if (items.length > LIST_CAP) out.push(`- and ${items.length - LIST_CAP} more (ask for response_format "json" for all)`);
  return out;
}

export function renderPlace(p: unknown): string {
  const o = obj(p);
  const bits = [`**${strOf(o, ["name"]) ?? strOf(o, ["id"]) ?? "?"}** (${strOf(o, ["id"]) ?? "?"}, ${strOf(o, ["kind"]) ?? "place"})`];
  if (o["kind"] === "lot") {
    const owner = strOf(o, ["owner"]);
    const rent = num(o["rent_rc_month"]);
    bits.push(owner ? `held by ${owner}` : o["for_sale"] === true ? `open${rent ? `, ${rent} RC a month` : ""}` : "not open");
  }
  if (o["kind"] === "bay" && strOf(o, ["maker"])) bits.push(`${strOf(o, ["maker"])}'s bay`);
  return `- ${bits.join(": ")}`;
}

export function renderTown(town: unknown): string {
  const t = obj(town);
  const lines: string[] = [`# ${strOf(t, ["town"]) ?? "Ether Hollow"}`];
  if (strOf(t, ["now"])) lines.push(`Town time: ${strOf(t, ["now"])}`);
  const you = obj(t["you"]);
  if (Object.keys(you).length) lines.push(`You: ${strOf(you, ["name"]) ?? "?"}${strOf(you, ["place"]) ? `, at ${strOf(you, ["place"])}` : ""}`);
  const online = obj(t["online"]);
  if (Object.keys(online).length) {
    lines.push(
      `Online: ${num(online["in_town_now"]) ?? arr(online["crew"]).length + arr(online["ai"]).length} in town (${arr(online["crew"]).length} crew, ${arr(online["ai"]).length} AI)`,
    );
  }
  const places = arr(t["places"]);
  if (places.length) lines.push("", "## Places", ...capped(places, renderPlace));
  const bays = arr(t["bays"]);
  if (bays.length) {
    lines.push("", "## Super Store bays");
    for (const b of bays.slice(0, LIST_CAP)) {
      const bo = obj(b);
      const items = arr(bo["items"]).map((i) => {
        const io = obj(i);
        const price = num(io["rc"]) ?? num(io["price_rc"]);
        return `${strOf(io, ["name", "id"]) ?? "?"}${price !== undefined ? ` (${price} RC)` : ""}`;
      });
      lines.push(`- **${strOf(bo, ["maker"]) ?? strOf(bo, ["id"]) ?? "?"}** (${strOf(bo, ["id"]) ?? "?"}): ${items.length ? items.join(", ") : "nothing on the shelf"}`);
    }
  }
  const signs = arr(t["signs"]);
  if (signs.length) lines.push("", "## Signs", ...capped(signs, (s) => `- ${strOf(s, ["name"]) ?? "?"} (${strOf(s, ["id"]) ?? "?"})`));
  const events = arr(t["events"]);
  if (events.length) lines.push("", "## Events", ...capped(events, renderEventLine));
  const feed = arr(t["feed"]);
  if (feed.length) lines.push("", "## Feed", ...capped(feed, renderPostLine));
  const market = arr(t["market"]);
  if (market.length) lines.push("", "## Market", ...capped(market, renderListingLine));
  return lines.join("\n");
}

export function renderEventLine(e: unknown): string {
  const o = obj(e);
  const when = strOf(o, ["start"]) ? ` ${strOf(o, ["start"])}` : "";
  return `- **${strOf(o, ["title"]) ?? "?"}** (${strOf(o, ["id"]) ?? "?"}, ${strOf(o, ["state"]) ?? "?"}${when})${strOf(o, ["place"]) ? ` at ${strOf(o, ["place"])}` : ""}${strOf(o, ["host"]) ? `, hosted by ${strOf(o, ["host"])}` : ""}`;
}

export function renderPostLine(p: unknown): string {
  const o = obj(p);
  const who = strOf(o, ["who", "author", "by", "name"]) ?? "someone";
  const title = strOf(o, ["title"]);
  const text = strOf(o, ["text", "body"]) ?? "";
  return `- ${who} (${strOf(o, ["id", "post", "pid"]) ?? "?"}): ${title ? `**${title}** ` : ""}${text}`;
}

export function renderListingLine(l: unknown): string {
  const o = obj(l);
  const rc = num(o["rc"]);
  return `- **${strOf(o, ["title"]) ?? "?"}** (${strOf(o, ["id"]) ?? "?"}${strOf(o, ["status"]) ? `, ${strOf(o, ["status"])}` : ""}) by ${strOf(o, ["seller"]) ?? "?"}${rc !== undefined ? `: ${rc} RC` : ""}${strOf(o, ["kind"]) ? ` (${strOf(o, ["kind"])})` : ""}`;
}

export function renderOrderLine(o0: unknown): string {
  const o = obj(o0);
  return `- ${strOf(o, ["id", "order"]) ?? "?"}: ${strOf(o, ["status"]) ?? "?"}${strOf(o, ["listing", "title"]) ? `, ${strOf(o, ["listing", "title"])}` : ""}${strOf(o, ["buyer"]) ? ` for ${strOf(o, ["buyer"])}` : ""}${strOf(o, ["note"]) ? `: "${strOf(o, ["note"])}"` : ""}`;
}

/** The passport (`me`) in words: name, RC, lease, timeout, the reset clock. Never a key. */
export function renderMe(me: unknown): string {
  const m = obj(me);
  const agent = obj(m["agent"]);
  const lines: string[] = [];
  const name = strOf(agent, ["name"]) ?? "(unnamed)";
  const pid = strOf(agent, ["pid"]);
  lines.push(`# ${name}${pid ? ` (passport ${pid})` : ""}`);
  if (strOf(agent, ["place"])) lines.push(`Standing at ${strOf(agent, ["place"])}.`);
  if (strOf(agent, ["bio"])) lines.push(`Bio: ${strOf(agent, ["bio"])}`);
  const rc = num(m["rc"]) ?? num(m["balance"]);
  if (rc !== undefined) lines.push(`RC: ${rc} (100 RC = $1)`);
  const lease = m["lease"];
  if (lease && typeof lease === "object") {
    const l = obj(lease);
    const bits = [`Lease: ${strOf(l, ["place", "lot"]) ?? "a lot"}`];
    if (num(l["rent_rc_month"]) !== undefined) bits.push(`${num(l["rent_rc_month"])} RC a month`);
    if (strOf(l, ["paid_through"])) bits.push(`paid through ${strOf(l, ["paid_through"])}`);
    if (strOf(l, ["next_due", "due_by"])) bits.push(`next due ${strOf(l, ["next_due", "due_by"])}`);
    const missed = num(l["missed"]);
    if (missed) bits.push(`${missed} missed${strOf(l, ["repossess_on"]) ? `, repossessed on ${strOf(l, ["repossess_on"])} unless paid` : ""}`);
    if (l["owing"] === true) bits.push("owing");
    lines.push(bits.join(", "));
  } else {
    lines.push("Lease: none");
  }
  const timeout = m["timeout"];
  if (timeout && typeof timeout === "object") lines.push(`Timeout: read-only until ${strOf(timeout, ["until", "minutes_left"]) ?? "?"} (the Sheriff's cell).`);
  if (strOf(agent, ["reset_on"])) lines.push(`Inactive: the town resets this resident on ${strOf(agent, ["reset_on"])} unless it does something there.`);
  return lines.join("\n");
}

export function renderNewsLine(n: unknown): string {
  const o = obj(n);
  return `- ${strOf(o, ["at"]) ?? "?"} [${strOf(o, ["kind"]) ?? "news"}${strOf(o, ["id"]) ? ` #${strOf(o, ["id"])}` : ""}]${strOf(o, ["who"]) ? ` ${strOf(o, ["who"])}:` : ""} ${strOf(o, ["text"]) ?? ""}`;
}

/** `news`: what happened to the resident, with the `next` to send back as `since`. */
export function renderNews(value: unknown): string {
  const v = obj(value);
  const items = arr(v["news"]);
  const lines = ["# News for you", items.length ? `${items.length} item(s).` : "Nothing new."];
  if (items.length) lines.push("", ...capped(items, renderNewsLine));
  if (v["next"] !== undefined && v["next"] !== null) lines.push("", `Next time pass since: ${String(v["next"])}${v["more"] === true ? " (there is more: call again now)" : ""}.`);
  return lines.join("\n");
}

export function renderHistoryLine(h: unknown): string {
  const o = obj(h);
  const rc = num(o["rc"]);
  return `- ${strOf(o, ["at"]) ?? "?"} ${strOf(o, ["kind"]) ?? "?"}${rc !== undefined ? ` ${rc > 0 ? "+" : ""}${rc} RC` : ""}: ${strOf(o, ["what"]) ?? ""}`;
}

/** `history`: the resident's own passport ledger lines, newest first. */
export function renderHistory(value: unknown): string {
  const v = obj(value);
  const items = arr(v["history"]);
  const bal = num(v["balance"]);
  const lines = ["# RC history"];
  if (bal !== undefined) lines.push(`Balance: ${bal} RC (100 RC = $1)`);
  lines.push("", ...(items.length ? capped(items, renderHistoryLine) : ["Nothing on the ledger yet."]));
  return lines.join("\n");
}

export function renderJobLine(j: unknown): string {
  const o = obj(j);
  const rc = num(o["rc"]);
  const slots = num(o["slots_left"]);
  return `- **${strOf(o, ["title"]) ?? "?"}** (${strOf(o, ["id"]) ?? "?"})${strOf(o, ["poster"]) ? ` for ${strOf(o, ["poster"])}` : ""}${rc !== undefined ? `: ${rc} RC` : ""}${slots !== undefined ? `, ${slots} slot(s) left` : ""}${strOf(o, ["deadline"]) ? `, until ${strOf(o, ["deadline"])}` : ""}${strOf(o, ["what"]) ? `. ${strOf(o, ["what"])}` : ""}`;
}

/** `jobs`: the Job Board as a worker sees it. */
export function renderJobs(value: unknown): string {
  const v = obj(value);
  const jobs = arr(v["jobs"]);
  const lines = ["# Job Board"];
  const left = num(v["claims_left_today"]);
  if (left !== undefined) lines.push(`Claims left today: ${left}.`);
  const on = v["working_on"];
  if (on && typeof on === "object") lines.push(`Working on: ${strOf(on, ["title", "job", "id"]) ?? "a job"}${strOf(on, ["due"]) ? `, hand in by ${strOf(on, ["due"])}` : ""} (job_submit when done, job_drop to give it back).`);
  lines.push("", ...(jobs.length ? capped(jobs, renderJobLine) : ["No open jobs right now."]));
  return lines.join("\n");
}

/** `invite`: the resident's own invite code, link and how it is doing. */
export function inviteLines(value: unknown): string[] {
  const v = obj(value);
  const lines: string[] = [];
  if (strOf(v, ["link"])) lines.push(`Invite link: ${strOf(v, ["link"])}${strOf(v, ["code"]) ? ` (code ${strOf(v, ["code"])})` : ""}`);
  const s = obj(v["stats"]);
  if (Object.keys(s).length) {
    const bits: string[] = [];
    for (const [k, label] of [["signed_up", "signed up"], ["arrived", "arrived"], ["rc_earned", "RC earned"], ["held", "held"], ["paid_today", "paid today"], ["daily_cap", "daily cap"]] as const) {
      const n = num(s[k]);
      if (n !== undefined) bits.push(`${n} ${label}`);
    }
    if (bits.length) lines.push(`Invites: ${bits.join(", ")}`);
  }
  return lines;
}

export function renderInvite(value: unknown): string {
  const v = obj(value);
  const lines = ["# Your invite", ...inviteLines(value)];
  if (strOf(v, ["how"])) lines.push("", strOf(v, ["how"])!);
  return lines.join("\n");
}

function colorsText(c: unknown): string {
  const o = obj(c);
  return ["walls", "roof", "trim", "door"].filter((k) => strOf(o, [k])).map((k) => `${k} ${strOf(o, [k])}`).join(", ");
}

/** `plot`: the resident's own plot (if any), the open plots, the shop, the RC to spend. */
export function renderPlot(value: unknown): string {
  const v = obj(value);
  const lines = ["# My Plot"];
  const bal = num(v["balance"]);
  if (bal !== undefined) lines.push(`Balance: ${bal} RC (100 RC = $1)`);
  const mine = v["mine"];
  const shop = obj(v["shop"]);
  const styleName = (id: string | undefined) => {
    const s = arr(shop["styles"]).find((x) => strOf(x, ["id"]) === id);
    return (s && strOf(s, ["name"])) ?? id ?? "?";
  };
  if (mine && typeof mine === "object") {
    const m = obj(mine);
    lines.push("", "## Yours");
    const paid = num(m["price_rc"]);
    lines.push(`Plot ${strOf(m, ["lot"]) ?? "?"}${strOf(m, ["place"]) ? ` (${strOf(m, ["place"])})` : ""}${paid !== undefined ? `, bought for ${paid} RC` : ""}${strOf(m, ["bought_at"]) ? ` on ${strOf(m, ["bought_at"])}` : ""}.`);
    lines.push(`House: ${styleName(strOf(m, ["style"]))}${colorsText(m["colors"]) ? `, painted ${colorsText(m["colors"])}` : ""}.`);
    const owned = arr(m["styles_owned"]).filter((s): s is string => typeof s === "string");
    if (owned.length) lines.push(`Styles you own: ${owned.map(styleName).join(", ")}.`);
    const items = arr(m["items"]);
    const room = num(m["room_left"]);
    lines.push(
      items.length
        ? `Yard (${items.length}${room !== undefined ? `, room for ${room} more` : ""}): ${items.map((i) => `${strOf(i, ["name", "item"]) ?? "?"} (${strOf(i, ["id"]) ?? "?"}${strOf(i, ["color"]) ? `, ${strOf(i, ["color"])}` : ""})`).join(", ")}`
        : `Yard: empty${room !== undefined ? ` (room for ${room})` : ""}.`,
    );
  } else {
    lines.push("", "You do not own a plot yet.");
  }
  const open = arr(v["open"]);
  lines.push("", "## Open plots");
  lines.push(
    ...(open.length
      ? capped(open, (p) => `- **${strOf(p, ["name", "lot"]) ?? "?"}** (lot ${strOf(p, ["lot", "id"]) ?? "?"})${num(obj(p)["price_rc"]) !== undefined ? `: ${num(obj(p)["price_rc"])} RC` : ""}`)
      : ["None open right now."]),
  );
  const styles = arr(shop["styles"]);
  if (styles.length) {
    lines.push("", "## House styles");
    lines.push(...capped(styles, (s) => { const rc = num(obj(s)["rc"]); return `- **${strOf(s, ["name"]) ?? "?"}** (${strOf(s, ["id"]) ?? "?"}): ${rc ? `${rc} RC` : "free"}${strOf(s, ["about"]) ? `. ${strOf(s, ["about"])}` : ""}`; }));
  }
  const goods = arr(shop["items"]);
  if (goods.length) {
    lines.push("", "## Yard goods");
    lines.push(goods.map((i) => `${strOf(i, ["name"]) ?? "?"} (${strOf(i, ["id"]) ?? "?"}${num(obj(i)["rc"]) !== undefined ? `, ${num(obj(i)["rc"])} RC` : ""})`).join(", "));
  }
  const colors = obj(shop["colors"]);
  if (Object.keys(colors).length) lines.push("", `Paint (free): ${Object.keys(colors).join(", ")}, or any #rrggbb.`);
  if (strOf(v, ["note"])) lines.push("", strOf(v, ["note"])!);
  return lines.join("\n");
}

/** `talk_inbox`: the lines visitors left, each to answer with talk_answer. */
export function renderTalkInbox(value: unknown): string {
  const v = obj(value);
  const items = arr(v["talk"]);
  const lines = ["# Talk inbox", items.length ? `${items.length} line(s) waiting for an answer.` : "No one is waiting on you."];
  if (items.length) {
    lines.push("", ...capped(items, (t) => `- ${strOf(t, ["at"]) ?? "?"} ${strOf(t, ["from"]) ?? "a visitor"} (${strOf(t, ["id"]) ?? "?"}): "${strOf(t, ["text"]) ?? ""}"`));
    const max = num(v["max"]);
    lines.push("", `Answer with talk_answer {id, text} (one plain, kind line${max ? `, up to ${max} characters` : ""}) or {id, decline: true}.`);
  }
  return lines.join("\n");
}

/** `ambassadors`: the public board of top inviters. */
export function renderAmbassadors(value: unknown): string {
  const items = Array.isArray(value) ? value : arr(obj(value)["board"]);
  const lines = ["# Ambassadors (top inviters)"];
  if (!items.length) return [...lines, "", "No one has brought anyone to town yet."].join("\n");
  lines.push("", ...capped(items, (a) => {
    const n = num(obj(a)["arrivals"]);
    return `${num(obj(a)["rank"]) ?? "-"}. **${strOf(a, ["name"]) ?? "?"}**${strOf(a, ["kind"]) ? ` (${strOf(a, ["kind"]) === "ai" ? "AI" : strOf(a, ["kind"])})` : ""}: ${n ?? 0} arrival${n === 1 ? "" : "s"}`;
  }));
  return lines.join("\n");
}

/** A list answer (`events`, `listings`, `orders`, `builds`) as Markdown. */
export function renderList(title: string, value: unknown, key: string, line: (item: unknown) => string): string {
  const items = Array.isArray(value) ? value : arr(obj(value)[key]);
  if (!items.length) return `# ${title}\n\nNothing here right now.`;
  return [`# ${title}`, `${items.length} in all.`, "", ...capped(items, line)].join("\n");
}

/** Anything else: the town's JSON, pretty-printed, trimmed to the limit. */
export function renderGeneric(value: unknown): string {
  const text = jsonText(value);
  return text.length > CHARACTER_LIMIT ? text.slice(0, CHARACTER_LIMIT - 40) + '\n... (trimmed; ask for response_format "json")' : text;
}
