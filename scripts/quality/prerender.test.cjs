/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const fc = require('../../server/server/node_modules/fast-check');

test('595ad535 / 20e92d11 / d72e2bc0 旧清单不得覆盖错误页，正常 canonical 仅入图一次', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'hao-seo-'));
  try {
    const build = join(dir, 'build');
    const script = join(dir, 'scripts/prerender-seo.js');
    fs.mkdirSync(build);
    fs.mkdirSync(join(dir, 'scripts'));
    fs.copyFileSync(join(__dirname, '../../frontend/scripts/prerender-seo.js'), script);
    const name = fc.stringMatching(/^[a-z]{1,12}$/);
    fc.assert(fc.property(name, name, fc.boolean(), (site, slug, prior) => {
      const origin = 'https://' + site + '.test';
      const path = '/category/' + slug;
      const routes = [
        { path, title: '最新' + slug }, { path: '/alias', canonicalPath: path, title: '别名' },
        { path: '/private', noindex: true },
      ];
      if (prior) routes.push({ path: '/404/?v=1', title: '旧错误标题', canonicalPath: '/', noindex: false });
      fs.writeFileSync(join(build, 'index.html'), '<html><head><title>旧首页</title><link rel="canonical" href="/"></head><body><div id="root"></div></body></html>');
      // 只执行临时副本；子进程内拦截所有 fetch，不连接站点。
      execFileSync(process.execPath, ['-e', `
        /** 返回当前属性生成的清单并验证 API 地址规范化。 */
        global.fetch = async url => {
          if (!url.startsWith("https://api.test/api/seo/prerender-manifest?")) throw Error(url);
          return new Response(process.env.MANIFEST);
        };
        require(process.argv[1]);
      `, script], { env: {
        SEO_SITE_ORIGIN: origin + '/prefix/', SEO_API_ORIGIN: 'https://api.test/api/',
        MANIFEST: JSON.stringify({ siteInfo: { siteName: site }, routes }),
      } });
      const error = fs.readFileSync(join(build, '404/index.html'), 'utf8');
      assert.ok(error.includes('<title>页面不存在 - ' + site + '</title>'));
      assert.match(error, /noindex,nofollow/);
      assert.doesNotMatch(error, /rel="canonical"|旧错误标题|旧首页/);
      const html = fs.readFileSync(join(build, path, 'index.html'), 'utf8');
      assert.ok(html.includes('<title>最新' + slug + '</title>'));
      assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
      const sitemap = fs.readFileSync(join(build, 'sitemap.xml'), 'utf8');
      assert.equal(sitemap.split('<loc>' + origin + path + '</loc>').length, 2);
      assert.doesNotMatch(sitemap, /\/(?:404|private|alias)<\/loc>/);
    }), { numRuns: 24, seed: 20261212 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
