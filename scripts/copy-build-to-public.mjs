import { cp, mkdir } from 'node:fs/promises';

const source = new URL('../dist/', import.meta.url);
const destination = new URL('../public/', import.meta.url);

await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true, force: true });
console.log('Copied Vite production assets into public/ for the Vercel Express deployment.');
