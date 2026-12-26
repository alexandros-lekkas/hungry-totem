export const SHOTS = {};
for (const name of process.argv[2].split(',')) {
  SHOTS[name] = (await import(`./${name}.mjs`)).default;
}
