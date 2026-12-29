// Where the recordings and textures are. The build puts a code made from the contents into each name, so a browser that
// kept an older version never mixes it with newer code.
const found = import.meta.glob<string>(['../assets/tex/*', '../assets/sounds/*.mp3'], { query: '?url', import: 'default', eager: true });

export function file(name: string): string {
  const url = found[`../assets/${name}`];
  if (!url) throw new Error(`No file called ${name}`);
  return url;
}
