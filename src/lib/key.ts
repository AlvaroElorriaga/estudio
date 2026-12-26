/** Fichas imprescindibles para aprobar Measure and Integration. Solo se marcan con una estrella: no cambian el plan. */
const KEY = new Set(`
m5-min-thm m5-min-proof m5-proj-thm m5-proj-proof m5-riesz-frechet m5-riesz-frechet-proof m5-bessel m5-basis-thm m5-basis-proof m5-proj-on m5-gs-example
x5-e12 x5-e13 x5-e14 x5-e17
m4-young m4-holder m4-holder-proof m4-cont-bounded m4-mink-int m4-kernel-recipe
x4-e11 x4-e12 x4-e21 x4-e22 x4-e23 x4-e24 x4-e25
m2-fatou m2-fatou-proof m2-dct m2-dct-proof m2-mct es-est-limits
x2-e19 x2-e21a x2-e21b x2-e21c x2-e21d x2-e21f
m2-param es-est-param x2-e24 x2-e25 x2-e26 ex-sem4
x2-e13 ex-sem1 m3-fubini m3-tonelli x3-e11 x3-e14 x3-e15b x3-e15e
`.trim().split(/\s+/));
export const isKey = (id: string) => KEY.has(id);
