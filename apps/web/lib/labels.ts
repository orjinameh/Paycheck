/** Plain-language names shared by server and browser code. */
export const KIND_RUNNER = 1;
export const KIND_REVIEWER = 2;

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const BRAND: Record<string, string> = { anthropic: "Anthropic", openai: "OpenAI", google: "Google", meta: "Meta", mistral: "Mistral", xai: "xAI", deepseek: "DeepSeek", qwen: "Qwen", cohere: "Cohere" };
/** A model family as people write it: "openai" becomes "OpenAI". */
export const familyLabel = (family: string) => BRAND[family.toLowerCase()] ?? cap(family);

export function verifierLabel(v: { kind: number; family: string }): string {
  if (v.kind === KIND_RUNNER) return "Runner";
  if (v.family === "rubber-stamp") return "Rubber-stamp reviewer";
  return `${familyLabel(v.family)} reviewer`;
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${words(n % 100)}` : ""}`;
}

/** The amount line of a check: "Fifty and 00/100". Amounts are 6-decimal token units. */
export function amountInWords(units: bigint): string {
  const whole = Number(units / 1_000_000n);
  const cents = Number((units % 1_000_000n) / 10_000n);
  const w = words(Math.min(whole, 999));
  return `${cap(w)} and ${String(cents).padStart(2, "0")}/100`;
}

export function relativeTime(unixSeconds: number, now = Date.now() / 1000): string {
  const d = Math.round(unixSeconds - now);
  const abs = Math.abs(d);
  const unit = abs < 90 ? [abs, "second"] : abs < 5400 ? [Math.round(abs / 60), "minute"] : abs < 129_600 ? [Math.round(abs / 3600), "hour"] : [Math.round(abs / 86_400), "day"];
  const text = `${unit[0]} ${unit[1]}${unit[0] === 1 ? "" : "s"}`;
  return d >= 0 ? `in ${text}` : `${text} ago`;
}
