// WordPress se posts utha kar har post ka alag page banata hai: /blogs/<slug>/index.html
import fs from 'fs';
const SITE = 'nikanuweb3.wordpress.com';
const BASE = 'https://nikanuweb.in/blogs';
const SRC = process.env.POSTS_FILE; // sirf testing ke liye

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dec = s => String(s ?? '').replace(/&#(\d+);/g,(m,n)=>String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi,(m,n)=>String.fromCharCode(parseInt(n,16))).replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&nbsp;/g,' ');
const plain = h => dec(String(h ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();


const clean = h => String(h ?? '')
  .replace(/<(script|style|object|embed|form)[\s\S]*?<\/\1>/gi, '')
  .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  .replace(/(href|src)\s*=\s*"\s*javascript:[^"]*"/gi, '$1="#"')
  .replace(/\s(srcset|sizes|width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '');
const fmtDate = d => { try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }); } catch (e) { return ''; } };

async function getPosts() {
  if (SRC) return JSON.parse(fs.readFileSync(SRC, 'utf8')).posts;
  const u = `https://public-api.wordpress.com/rest/v1.1/sites/${SITE}/posts/?number=100&order_by=date&order=DESC&fields=ID,title,slug,date,modified,excerpt,content,featured_image,categories,status`;
  const r = await fetch(u);
  if (!r.ok) throw new Error('WordPress API error ' + r.status);
  return (await r.json()).posts || [];
}

const posts = (await getPosts()).filter(p => !p.status || p.status === 'publish');
if (!posts.length) { console.log('Koi post nahi mila, kuch change nahi kiya.'); process.exit(0); }

const tpl = fs.readFileSync('blog.html', 'utf8');
const old = fs.existsSync('posts-manifest.json') ? JSON.parse(fs.readFileSync('posts-manifest.json', 'utf8')) : [];
const slugs = [];

for (const p of posts) {
  const slug = String(p.slug).replace(/[^a-zA-Z0-9\-_%]/g, '');
  if (!slug || ['blog', 'blogs', 'index', 'assets', '.github'].includes(slug)) continue;
  const title = plain(p.title);
  const desc = plain(p.excerpt).slice(0, 160);
  const url = `${BASE}/${slug}/`;
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: title, description: desc, image: p.featured_image || undefined, datePublished: p.date, dateModified: p.modified || p.date, mainEntityOfPage: url, author: { '@type': 'Organization', name: 'Nikanu Web Solutions' }, publisher: { '@type': 'Organization', name: 'Nikanu Web Solutions', logo: { '@type': 'ImageObject', url: 'https://nikanuweb.in/android-chrome-192x192.png' } } }).replace(/</g, '\\u003c');
  const head = `<title>${esc(title)} – NIKANU WEB SOLUTIONS</title>
<meta name="description" content="${esc(desc)}" id="md">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}">${p.featured_image ? `<meta property="og:image" content="${esc(p.featured_image)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${ld}</script>`;
  const content = clean(p.content);
  const words = plain(p.content).split(' ').filter(Boolean).length;
  const cat = Object.keys(p.categories || {}).map(dec).filter(c => c && c.toLowerCase() !== 'uncategorized')[0] || '';
  const cover = p.featured_image && !content.includes(p.featured_image) ? `<div class="cover"><img alt="${esc(title)}" src="${esc(p.featured_image)}"></div>` : '';
  const app = `<main id="app" data-pre="1"><div class="wrap"><header class="hero phero"><a class="back" href="https://nikanuweb.in/blogs">&larr; All Blogs</a><div style="margin-top:22px">${cat ? `<span class="pcat">${esc(cat)}</span>` : ''}</div><h1>${esc(title)}</h1><div class="pmeta"><span>By Nikanu Web Solutions</span><span>${esc(fmtDate(p.date))}</span><span>${Math.max(1, Math.round(words / 200))} min read</span></div></header>${cover}<article class="pb" id="pb">${content}</article></div></main>`;
  let html = tpl.replace(/<title>[\s\S]*?<\/title>\s*<meta name="description"[^>]*id="md">/, () => head);
  html = html.replace(/<main id="app">[\s\S]*?<\/main>/, () => app);
  if (html === tpl) throw new Error('blog.html ka head match nahi hua');
  fs.mkdirSync(slug, { recursive: true });
  fs.writeFileSync(`${slug}/index.html`, html);
  slugs.push({ slug, date: (p.modified || p.date || '').slice(0, 10) });
}

// jo post WordPress se hata diya, uska page bhi hata do
for (const s of old) if (!slugs.find(x => x.slug === s)) fs.rmSync(s, { recursive: true, force: true });
fs.writeFileSync('posts-manifest.json', JSON.stringify(slugs.map(x => x.slug), null, 1));

const sm = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  `<url><loc>${BASE}/</loc></url>\n` + slugs.map(x => `<url><loc>${BASE}/${x.slug}/</loc>${x.date ? `<lastmod>${x.date}</lastmod>` : ''}</url>`).join('\n') + `\n</urlset>\n`;
fs.writeFileSync('sitemap-blogs.xml', sm);
console.log('Bane pages:', slugs.length);
