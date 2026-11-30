/* global document -- the callback runs in the browser page */
/** Resolves once every finite CSS animation and transition has finished, so
 *  contrast checks never see text part-way through an entrance fade.
 *  Looping animations (skeleton wave, spinners) are ignored. */
export const animationsDone = (page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.playState !== "running" ||
          a.effect?.getTiming().iterations === Infinity,
      ),
  );
