// Beyond the cosmic horizon: the rest of our universe, our universe as a bubble, and the
// multiverse of eternal inflation.
//
// Nothing in this file has been observed. The texts say what the theories claim and how the
// picture is drawn; distances and radii are the ones the map in core/cosmology.js gives for
// its one assumed number, the curvature of space.

import { BUBBLE, EVENT_HORIZON_LY, FUTURE_VISIBILITY_LY, OMEGA_K } from "../core/cosmology.js";

const gly = (ly, digits = 0) => (ly / 1e9).toFixed(digits);

/** Farthest the camera can pull back when this layer is on, light-years on the map. */
export const MULTIVERSE_MAX_LY = 2.65e15;

/** Places past the observable universe, in the same form as PLACES in cosmos.js. */
export const THEORY_PLACES = [
  { id: "place:beyond", name: "Beyond the Horizon", anchor: "sun", d: 4.6e11, theory: true, blurb: "The rest of our universe: there, but for ever out of sight.",
    info: { description: "The observable universe is not all there is, only the part whose light has had time to reach us. Space is flat to within half a percent, which means that unless it loops back on itself in some unusual way there is at least several hundred times more of it, and most likely unimaginably more, filled with galaxies like the ones we know. None of it can be seen, so from here outward this is a map drawn from theory, not from data. It shows what an expanding bubble universe would look like from outside: the farther from us, the younger. Mature galaxies give way to young blue ones, then to the dark ages before the first stars, then to a thin shell of glowing plasma where the Big Bang is still under way.",
      facts: [`Light leaving a galaxy more than ${gly(EVENT_HORIZON_LY, 1)} billion light-years away today will never reach us`, `However long we wait, we will never see farther than ${gly(FUTURE_VISIBILITY_LY)} billion light-years`, "Inflation suggests the whole is at least 10²³ times wider than the part we can see", "If space goes on for ever, everything possible happens somewhere: by one estimate an exact copy of you is about 10^(10²⁹) metres away"],
      wiki: "https://en.wikipedia.org/wiki/Cosmological_horizon" } },
  { id: "place:bubble", name: "Our Bubble Universe", anchor: "sun", d: 1.0e12, theory: true, blurb: "Our whole universe as one bubble in inflating space.",
    info: { description: "Eternal inflation, a widely studied but unproven consequence of the theory of cosmic inflation, says our universe began as a bubble that formed in a far larger expanse of inflating space, the way a bubble of steam forms in boiling water. The wall of the bubble races outward at almost the speed of light. From outside, the bubble is finite and its whole history is laid out in shells: the Big Bang is happening just behind the advancing wall, and the oldest part, our own 13.8-billion-year-old neighbourhood, is in the middle. From inside, the very same bubble is an infinite universe, which is why no one within it could ever reach the wall.",
      facts: [`Drawn for a curvature of ${OMEGA_K}, near the limit of what measurements allow: the wall is then ${gly(BUBBLE.wall)} billion light-years away on this map. If space is flatter, it is farther`, "A bubble universe must be very slightly negatively curved. Finding the opposite curvature at one part in 10,000 would rule the idea out", "A collision with another bubble would leave a disc-shaped bruise on the microwave background. A search of the WMAP sky found none it could confirm", "Between the Big Bang shell and the wall the bubble is still inflating: empty space, tinted here so that it shows"],
      wiki: "https://en.wikipedia.org/wiki/Eternal_inflation" } },
  { id: "place:multiverse", name: "The Multiverse", anchor: "sun", d: 1.6e13, theory: true, blurb: "Bubble universes without end, if eternal inflation is right.",
    info: { description: "If inflation is eternal, bubbles never stop forming, and the space between them swells faster than they can fill it. Every bubble is a universe as endless on the inside as ours. If string theory's 'landscape' is right, each settles into its own vacuum, with its own particles, forces and dark energy, and almost none could hold an atom together, let alone a star. This is a hypothesis, not an observation. No other universe has been detected, and whether one ever could be is itself in dispute.",
      facts: ["Sizes follow the rule the theory predicts: for every bubble there are about eight half as wide, without end", "String theory allows some 10⁵⁰⁰ different vacua; later counts run far higher", "In a typical vacuum, dark energy would be about 10¹²⁰ times stronger than ours", "Colours are a key, not a prediction: gold, physics like ours; blue, runaway expansion; red, collapsed; green, hidden dimensions unrolled", "The 'many worlds' of quantum mechanics are a different idea. They are not places, so they cannot be drawn here"],
      wiki: "https://en.wikipedia.org/wiki/Multiverse" } },
];

/** Rungs added to the zoom ruler (see SCALE_LADDER in cosmos.js). */
export const THEORY_LADDER = [
  { km: 9.5e24, label: "Our bubble" },
  { km: 3.1e27, label: "Multiverse" },
];

/**
 * The vacua a bubble can settle into, as drawn. `share` is the fraction of bubbles of each
 * kind and is a guess: nobody knows the proportions. `id` is the number the shader switches on.
 */
export const BUBBLE_KINDS = [
  { id: 0, key: "runaway", share: 0.44, name: "Runaway Universe", label: "Runaway universe", color: "#8fa8ff",
    stats: [["Vacuum energy", "far above ours"], ["Dimensions of space", "3"], ["Fate", "expands for ever, empty"]],
    info: { description: "A bubble whose vacuum holds far more energy than ours, as almost all are expected to. Space inside it doubles in size countless times a second, so fast that no two particles ever stay together: no atoms, no stars, no galaxies, for ever. Because it never stops inflating, new bubbles keep forming inside it.",
      facts: ["Its dark energy may be 10¹²⁰ times as strong as ours", "Our own universe may have formed inside a bubble like this one"], wiki: "https://en.wikipedia.org/wiki/Cosmological_constant_problem" } },
  { id: 1, key: "collapsed", share: 0.36, name: "Collapsed Universe", label: "Collapsed universe", color: "#ff7a4d",
    stats: [["Vacuum energy", "negative"], ["Dimensions of space", "3"], ["Fate", "big crunch"]],
    info: { description: "A bubble whose vacuum energy is negative. Whatever its other laws, gravity wins: the space inside stopped expanding and fell in on itself in a big crunch, in most cases a tiny fraction of a second after it formed. The dark middle is where time has already ended. The glowing shell around it is space still on its way there.",
      facts: ["In the simplest counts about half of all vacua are of this kind", "A dead end: no further bubbles can form inside"], wiki: "https://en.wikipedia.org/wiki/Anti-de_Sitter_space" } },
  { id: 2, key: "unrolled", share: 0.13, name: "Unrolled Universe", label: "Unrolled universe", color: "#7fe6cf",
    stats: [["Vacuum energy", "zero"], ["Dimensions of space", "9"], ["Fate", "expands for ever, cold"]],
    info: { description: "String theory needs six extra dimensions of space, curled up too small to see. In this bubble they have unrolled, so all nine dimensions are large. Its vacuum energy is exactly zero and it expands gently for ever, but the particles and forces that build atoms depend on the shape of the curled-up dimensions, and here there is no shape left.",
      facts: ["Physicists call this decompactification", "One way a universe like ours could eventually end"], wiki: "https://en.wikipedia.org/wiki/Compactification_(physics)" } },
  { id: 3, key: "sibling", share: 0.07, name: "Sibling Universe", label: "Sibling universe", color: "#ffd27a",
    stats: [["Vacuum energy", "same as ours"], ["Dimensions of space", "3"], ["Fate", "stars, then a long dark"]],
    info: { description: "A bubble that settled into the same vacuum as ours: the same particles, the same forces, the same dark energy. The inflating space that produced our universe should go on producing others like it, each with its own Big Bang and its own galaxies. Its history would differ from ours in every detail, because the seeds of its galaxies were random.",
      facts: ["Gold marks the layer where stars are shining", "It is older than our bubble, so that layer has moved out toward the wall and the middle has gone dark"], wiki: "https://en.wikipedia.org/wiki/Eternal_inflation" } },
];

/**
 * Bubbles picked out of the foam to be named and flown to. `kind` indexes BUBBLE_KINDS and
 * `size` is the range of radii to choose from, in units of our own bubble's: big enough to be
 * seen, and labelled, in the view the Multiverse place opens on. The newborn has to be smaller
 * than ours, since that is what makes it one, and shows up only closer in.
 */
export const SPECIMENS = [
  { key: "runaway", kind: 0, size: [2.5, 8], clean: true },
  { key: "collapsed", kind: 1, size: [2.5, 8], clean: true, crunched: true },
  { key: "unrolled", kind: 2, size: [2.2, 8], clean: true },
  { key: "sibling", kind: 3, size: [2.5, 6], clean: true },
  { key: "newborn", kind: 3, size: [0.42, 0.84], clean: true, name: "Newborn Bubble", label: "Newborn bubble",
    stats: [["Vacuum energy", "same as ours"], ["Dimensions of space", "3"], ["Fate", "its Big Bang is still to come"]],
    info: { description: "A bubble that has only just formed, in the same vacuum as ours. Its wall already moves at nearly the speed of light, but inside it inflation has not finished: there has been no Big Bang yet, and the bubble holds nothing but the energy of empty space. Our own bubble looked like this before the first of its matter appeared.",
      facts: ["On this map small means young", "Seen from inside, even this bubble is already infinite"], wiki: "https://en.wikipedia.org/wiki/False_vacuum_decay" } },
  { key: "colliding", kind: -1, size: [2.0, 8], collided: true, name: "Colliding Universes", label: "Colliding universes",
    stats: [["Vacuum energy", "two different vacua"], ["Dimensions of space", "3 in each"], ["Fate", "a wall forms between them"]],
    info: { description: "Two bubbles that formed close enough together for their walls to meet. Where they touch, the walls destroy each other in a burst of energy and a new wall forms between the two vacua. Had this happened to our bubble within the part we can see, it would have left a disc-shaped bruise on the microwave background.",
      facts: ["Every bubble is eventually struck by others, though most collisions are far out of sight", "A search of the WMAP sky turned up four candidate bruises but could not confirm any"], wiki: "https://en.wikipedia.org/wiki/Eternal_inflation" } },
];

/** One line for the info panel of every bubble. */
export const BUBBLE_CREDIT = "A sample drawn from a statistical model of eternal inflation, not an object anyone has seen.";
