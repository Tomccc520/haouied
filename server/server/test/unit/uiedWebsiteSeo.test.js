/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */

import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { renderWebsiteHtml, storeScreenshots } = require('../../app/util/websiteSeo');
const WebsiteSeoService = require('../../app/service/uied/websiteSeo');
const SeoCenterService = require('../../app/service/uied/seoCenter');
const FrontendController = require('../../app/controller/uied/frontend');
const origin = 'https://example.test';
const canonical = origin + '/website/visible-tool';
const shell = '<!doctype html><html><head><title>首页</title><meta name="robots" content="noindex">'
  + '<link rel="canonical" href="https://example.test/"><script src="/static/js/main.hash.js"></script></head>'
  + '<body><div id="root"><main id="seo-prerender-content"><p>旧首页正文</p></main></div></body></html>';

describe('网站详情首屏与搜索引擎推送', () => {
  it('替换首页元数据，保留应用资源，正文按纯文本转义', () => {
    const html = renderWebsiteHtml(shell, {
      title: '工具 & 示例', name: '工具', description: 'SEO 描述', intro: '一句话简介', keywords: '工具',
      canonical, image: origin + '/cover.png', bodyContent: '<p>功能介绍 &lt;svg onload=x&gt;</p><script>bad()</script>',
    });
    expect(html).toContain('<title>工具 &amp; 示例</title>');
    expect(html).toContain('content="SEO 描述"');
    expect(html).toContain(`rel="canonical" href="${canonical}"`);
    expect(html).toContain('property="og:image" content="https://example.test/cover.png"');
    expect(html).toContain('src="/static/js/main.hash.js"');
    expect(html).toContain('<h1>工具</h1><p>一句话简介</p><p>功能介绍 &lt;svg onload=x&gt;</p>');
    expect(html).not.toMatch(/旧首页正文|<title>首页|noindex|bad\(\)/);
  });

  it('仅已发布记录可以生成 HTML，模板暂不可用时能在下一次请求恢复', async () => {
    const service = new WebsiteSeoService({ app: {} });
    service.metadata = vi.fn().mockResolvedValueOnce(null).mockResolvedValue({
      title: '工具', name: '工具', canonical, image: origin + '/cover.png',
    });
    service.loadShell = vi.fn().mockResolvedValueOnce('').mockResolvedValue(shell);
    expect(await service.page('draft', origin)).toEqual({ status: 404 });
    expect(service.loadShell).not.toHaveBeenCalled();
    expect(await service.page('visible-tool', origin)).toEqual({ status: 503 });
    expect(await service.page('visible-tool', origin)).toMatchObject({ status: 200, canonical });
  });

  it('同一公开入口更新标题、描述和正文后立即生效，下架后不再提供旧 HTML', async () => {
    let entry = {
      id: '81', slug: 'visible-tool', name: '示例工具',
      seoTitle: '旧标题', seoDescription: '旧描述', detailContent: '<p>旧正文</p>',
    };
    const headers = new Map();
    const ctx = {
      app: {}, params: { idOrSlug: '81' },
      set: (name, value) => headers.set(name, value),
      logger: { error: vi.fn() },
      service: { uied: {
        frontend: {
          getWebsiteDetail: vi.fn(async () => entry),
          buildSeoTitle: title => title,
          buildWebsitePermalinkPath: (_permalink, _id, slug) => `/website/${slug}`,
        },
        setting: { get: vi.fn(async () => ({ structure: 'name' })), getSiteInfo: vi.fn(async () => ({})) },
        seoCenter: { resolveSiteOrigin: () => origin },
      } },
    };
    const seo = new WebsiteSeoService(ctx);
    seo.loadShell = vi.fn(async () => shell);
    ctx.service.uied.websiteSeo = seo;
    const controller = new FrontendController(ctx);

    await controller.websitePage();
    expect(ctx.status).toBe(200);
    expect(ctx.body).toContain('<title>旧标题</title>');
    expect(headers.get('Cache-Control')).toContain('no-store');

    entry = { ...entry, seoTitle: '新标题', seoDescription: '新描述', detailContent: '<p>新正文</p>' };
    for (const identifier of ['81', 'visible-tool']) {
      ctx.params.idOrSlug = identifier;
      await controller.websitePage();
      expect(ctx.status).toBe(200);
      expect(headers.get('X-Uied-Website-Canonical')).toBe(canonical);
      expect(ctx.body).toContain('<title>新标题</title>');
      expect(ctx.body).toContain('name="description" content="新描述"');
      expect(ctx.body).toContain('<p>新正文</p>');
      expect(ctx.body).not.toMatch(/旧标题|旧描述|旧正文/);
    }

    entry = null;
    headers.clear();
    await controller.websitePage();
    expect(ctx.status).toBe(404);
    expect(headers.get('Cache-Control')).toContain('no-store');
    expect(headers.has('X-Uied-Website-Canonical')).toBe(false);
    expect(ctx.body).toContain('noindex,nofollow');
    expect(ctx.body).not.toMatch(/旧标题|新标题/);
  });

  it('反代 HTTPS 与详情规范地址一致，推送拒绝错误页和不匹配的 canonical', async () => {
    const ctx = {
      app: {},
      request: { origin: 'http://example.test' },
      host: 'example.test',
      get: vi.fn(() => 'https'),
      service: { uied: { websiteSeo: { loadShell: vi.fn(async () => shell) } } },
      curl: vi.fn(),
    };
    const service = new SeoCenterService(ctx);
    expect(service.resolveSiteOrigin('http://example.test')).toBe(origin);
    ctx.curl.mockResolvedValueOnce({ status: 404, headers: {} });
    await expect(service.checkWebsitePushAvailability([canonical])).rejects.toThrow('尚未公开可访问');
    ctx.curl.mockResolvedValueOnce({ status: 200, headers: { 'x-uied-website-canonical': origin + '/' } });
    await expect(service.checkWebsitePushAvailability([canonical])).rejects.toThrow('尚未公开可访问');
    ctx.curl.mockResolvedValueOnce({ status: 200, headers: { 'x-uied-website-canonical': canonical } });
    await expect(service.checkWebsitePushAvailability([canonical])).resolves.toBeUndefined();
    await expect(service.checkWebsitePushAvailability(['https://other.test/website/tool'])).rejects.toThrow('规范链接');
  });

  it('保留旧截图和后台表单只提交 URL 时的既有替代文字', () => {
    expect(storeScreenshots(['/old.png', '/home.png'], [
      { url: '/home.png', alt: '产品首页', caption: '入口说明' },
    ])).toEqual(['/old.png', { url: '/home.png', alt: '产品首页', caption: '入口说明' }]);
  });
});
