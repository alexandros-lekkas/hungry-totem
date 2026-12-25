/** Names that strangers read, in the list of open rooms. Friends in a room see each other's names as they are. */
import { plain } from '../safe';

/** Turned by thirteen letters, so that nobody has to read them here. */
const turned = (words: string) => words.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)).split(' ');
const DIRTY = turned('avttre avttn snttbg sntbg shpx phag fuvg ovgpu juber fyhg cbea cravf chffl ergneq wvmm encvfg uvgyre genaal puvax jrgonpx znfgheong ohggubyr nffubyr avccyr obbo obare jnaxre gjng xxx fhvpvqr xvyylbh cbhgna chgna znynxn tnzbg tnzvfb cbhfgv neuvqv xnevbyv zbhavn zvreqn znevpba cvatn cbeen pnenyub fpurvff svpxra sbgmr nefpuybpu fpujhpugry zreqr fnybcr raphyr oylng cvmq');
/** These are also parts of good names, so only alone. */
const ALONE = turned('anmv phz encr nany nahf frk xlf xvxr tbbx pbba pbpx qvpx fhxn uhl uhv chgn snt gvgf');
/** The same letter in another alphabet, or a number that looks like one. */
const LIKE: Record<string, string> = {
  0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', 'ß': 'ss', 'ı': 'i', 'ø': 'o',
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'u', φ: 'f', χ: 'h', ψ: 'ps', ω: 'o',
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ы: 'y', э: 'e', ю: 'yu', я: 'ya', і: 'i',
};
/** An address, a number to call, or a way out of the game. */
const ELSEWHERE = /https?|www|\.\s*(com|net|org|gg|gr|io|me|tv|ru|de|uk|xyz|link)\b|@|discord|telegram|whatsapp|snapchat|onlyfans|(\d\D?){6}/i;

/** The name if strangers may read it. Otherwise nothing: then the list says what it says of somebody without a name. */
export function decent(name: unknown): string {
  const clean = plain(name, 14);
  const letters = [...clean.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')].map((c) => LIKE[c] ?? c).join('').replace(/[^a-z]/g, '');
  // Also with letters held down: "fuuuck".
  const once = (w: string) => w.replace(/(.)\1+/g, '$1');
  const bad = ELSEWHERE.test(clean) || ALONE.includes(letters) || ALONE.includes(once(letters))
    || DIRTY.some((w) => letters.includes(w) || (once(w).length > 3 && once(letters).includes(once(w))));
  return bad ? '' : clean;
}
