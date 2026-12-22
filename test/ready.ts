/** Runs before every test file: nobody has to remember that a match needs its physics loaded. */
import { physicsReady } from '../src/sim/physics';

await physicsReady;
