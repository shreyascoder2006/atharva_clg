import { frame } from './frame';

/** Cloud drift: about 0.002 rad/s eastward. Anything faster reads as a screensaver. */
const DRIFT = 0.002;

/** Horizontal cloud offset in texture U, shared by the cloud shell and the surface's cloud shadows. */
export const cloudShift = () => (frame.animTime * DRIFT) / (2 * Math.PI);
