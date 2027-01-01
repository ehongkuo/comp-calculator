let fills = 0;
/** One more price was filled in. The price's field starts over with it, along with anything half typed there. */
export const countFill = () => {
  fills++;
};
/** How many times a price was filled in since the page opened. */
export const fillsSoFar = () => fills;
