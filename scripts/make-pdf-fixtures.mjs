// #102: makes the PDFs in src/test/pdf/ the way a phone does: a recipe page
// printed to PDF by a browser, with the browser's header (date, page title)
// and footer (address, page counter). Run with `node scripts/make-pdf-fixtures.mjs`;
// set CHROMIUM_PATH when Playwright's own Chromium is not installed.
//
//   recipe.pdf           one page, a step that wraps onto a second line
//   recipe-two-pages.pdf the ingredient list runs across the page break
//   scan.pdf             a recipe drawn as a picture: no text layer
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = new URL('../src/test/pdf/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const style = `<style>
  body { font-family: Helvetica, Arial, sans-serif; font-size: 14px; margin: 0 24px; }
  h1 { font-size: 26px; } h2 { font-size: 18px; } li { margin: 4px 0; }
</style>`;

const pages = {
  'recipe.pdf': {
    title: 'Weeknight Lentil Soup - Example Kitchen',
    path: '/weeknight-lentil-soup/',
    body: `<h1>Weeknight Lentil Soup</h1>
      <p>Prep Time 10 minutes</p><p>Cook Time 30 minutes</p><p>Servings 4</p>
      <h2>Ingredients</h2>
      <ul><li>1 cup dried brown lentils</li><li>1 onion, diced</li><li>2 carrots, sliced</li>
      <li>4 cups vegetable broth</li><li>1 teaspoon ground cumin</li></ul>
      <h2>Instructions</h2>
      <ol><li>Soften the onion and carrots in a large pot over medium heat with a splash of oil, stirring now and then, until the onion is clear and just starting to brown at the edges.</li>
      <li>Add the lentils, broth and cumin.</li><li>Simmer until the lentils are tender.</li></ol>`,
  },
  'recipe-two-pages.pdf': {
    title: 'Big Batch Chili - Example Kitchen',
    path: '/big-batch-chili/',
    body: `<h1>Big Batch Chili</h1><p>Servings 12</p>
      <div style="height: 760px"><p>We make this every autumn for the whole street. It freezes well.</p></div>
      <h2>Ingredients</h2>
      <ul><li>2 pounds ground beef</li><li>2 onions, diced</li><li>4 cloves garlic, minced</li>
      <li>2 cans kidney beans, drained</li><li>2 cans diced tomatoes</li><li>3 tablespoons chili powder</li>
      <li>1 tablespoon ground cumin</li><li>2 teaspoons salt</li></ul>
      <h2>Instructions</h2>
      <ol><li>Brown the beef with the onions and garlic.</li><li>Add everything else and simmer for an hour.</li></ol>`,
  },
  'scan.pdf': {
    title: 'Scanned card',
    path: '/scan/',
    body: `<canvas id="card" width="600" height="300"></canvas>
      <script>
        const ctx = document.getElementById('card').getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 600, 300);
        ctx.fillStyle = '#000'; ctx.font = '28px serif';
        ['Grandma Soup', 'Ingredients', '1 cup lentils', 'Simmer.'].forEach((t, i) => ctx.fillText(t, 20, 50 + i * 60));
      </script>`,
  },
};

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const page = await browser.newPage();
for (const [file, { title, path, body }] of Object.entries(pages)) {
  const html = `<!doctype html><html><head><title>${title}</title>${style}</head><body>${body}</body></html>`;
  await page.route('https://kitchen.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: html }),
  );
  await page.goto(`https://kitchen.example${path}`);
  await page.pdf({
    path: new URL(file, OUT).pathname,
    format: 'Letter',
    displayHeaderFooter: true,
    headerTemplate:
      '<div style="font-size:8px;width:100%;padding:0 12px"><span class="date"></span> <span class="title"></span></div>',
    footerTemplate:
      '<div style="font-size:8px;width:100%;padding:0 12px"><span class="url"></span> <span class="pageNumber"></span>/<span class="totalPages"></span></div>',
    margin: { top: '48px', bottom: '48px' },
  });
  await page.unrouteAll();
}
await browser.close();
