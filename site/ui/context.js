// What every part of the page shares: how to find an element, whether motion is welcome, and the state of the live card.

export const $ = (id) => document.getElementById(id);
export const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const state = { owner: null, theme: "expressive", style: "content", key: null, mood: "steady", heroOn: true, song: null, look: null, kind: null, kindAt: 0 };
