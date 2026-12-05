// Development-only acquisition of explicitly licensed illustrative photographs.
import fs from 'node:fs/promises';
const root = new URL('../assets/', import.meta.url);
await fs.mkdir(root, { recursive: true });
const photos = [
  ['hero', 'various-ceramic-bowls-and-kitchen-utensils-arranged-decoratively-BU25z-gf4N4', 'Magdalena Raczka'],
  ['linen', 'stack-of-linen-napkins-and-ceramic-cups-on-table-IIXtlWowNpQ', 'Eric Human'],
  ['bowls', 'white-ceramic-bowl-on-white-wooden-shelf-RHOqlqbqKMY', 'Luisa Brimble'],
  ['board', 'a-wooden-cutting-board-sitting-on-top-of-a-counter-uOnV307bZJw', 'Clay Banks'],
  ['spoons', 'brown-wooden-spoons-on-ceramic-canister-on-white-top-surface-68CDDj03rks', 'Good Days Digital'],
  ['cup', 'white-ceramic-mug-beside-clear-glass-mug-on-brown-wooden-table-wbIrp4c_8Qw', 'Louis Hansel'],
  ['tray', 'a-wooden-tray-with-a-glass-bowl-and-a-spoon-gnOymkmnKHI', 'Oleksandra Bardash'],
  ['mug', 'black-ceramic-mug-on-brown-wooden-table-cmQ13SkCZmc', 'John Forson']
];
const manifest = await Promise.all(photos.map(async ([name, slug, author]) => {
  const source = `https://unsplash.com/photos/${slug}`;
  const response = await fetch(source);
  if (!response.ok) throw new Error(`${name} page ${response.status}`);
  const html = await response.text();
  const tag = html.match(/<meta[^>]+property="og:image"[^>]+>/)?.[0];
  const raw = tag?.match(/content="([^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  if (!raw || !raw.startsWith('https://images.unsplash.com/')) throw new Error(`${name} image missing`);
  const url = new URL(raw); url.search = '';
  url.searchParams.set('auto','format'); url.searchParams.set('fit','crop');
  url.searchParams.set('w', name === 'hero' ? '1600' : '900'); url.searchParams.set('q','82'); url.searchParams.set('fm','jpg');
  const image = await fetch(url); if (!image.ok) throw new Error(`${name} download ${image.status}`);
  await fs.writeFile(new URL(`${name}.jpg`, root), Buffer.from(await image.arrayBuffer()));
  return { file: `assets/${name}.jpg`, source, author, license: 'https://unsplash.com/license', image: url.href };
}));
await fs.writeFile(new URL('sources.json', root), JSON.stringify(manifest,null,2)+'\n');
for (const [file,url] of [['Newsreader.ttf','https://raw.githubusercontent.com/google/fonts/main/ofl/newsreader/Newsreader%5Bopsz%2Cwght%5D.ttf'],['OFL-Newsreader.txt','https://raw.githubusercontent.com/google/fonts/main/ofl/newsreader/OFL.txt']]) {
  const r=await fetch(url); if(!r.ok)throw new Error(`${file} ${r.status}`); await fs.writeFile(new URL(file,root),Buffer.from(await r.arrayBuffer()));
}
console.log('Saved 8 licensed photographs, font and license.');
