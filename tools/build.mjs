// Inlines src/* into one self-contained page: dist/virus-b-editor.html
import fs from 'node:fs';
const src = new URL('../src/', import.meta.url);
let html = fs.readFileSync(new URL('index.html', src), 'utf8');
html = html.replace(/\/\*INLINE:([\w.]+)\*\//g, (_, f) => {
  const s = fs.readFileSync(new URL(f, src), 'utf8');
  if (s.includes('</script')) throw new Error(f + ' contains </script');
  return s;
});
fs.mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../dist/virus-b-editor.html', import.meta.url), html);
console.log('dist/virus-b-editor.html', html.length, 'bytes');
