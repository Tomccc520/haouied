/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

import { createRequire } from 'node:module';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const FrontendService = require('../../app/service/uied/frontend');
const SeoScraperService = require('../../app/service/uied/seoScraper');
const WordpressConfigService = require('../../app/service/uied/wordpressConfig');
const WebsiteSeoService = require('../../app/service/uied/websiteSeo');
const FrontendController = require('../../app/controller/uied/frontend');
const { screenshotDetails, storeScreenshots } = require('../../app/util/websiteSeo');
const origin = 'https://example.test';
const shell = '<html><head><title>旧首页</title><link rel="canonical" href="https://example.test/">'
  + '<script src="/static/js/main.hash.js"></script></head><body><div id="root"></div></body></html>';

const released = fc.constantFrom(null, '', 'active', 'normal', 'draft', 'offline', 'failed');
const relationIds = [1, 2, 3, 100, 101, 102, 103, 999];
const relations = fc.array(fc.constantFrom(...relationIds), { maxLength: 8 });
const collection = fc.array(fc.record({
  primary: fc.constantFrom(...relationIds), secondary: relations,
  status: released, deleted: fc.boolean(),
}), { maxLength: 24 });

/** 按数据库查询契约构造分类与网站数据，并记录查询次数。 */
function publicPageFixture(entries, { visible = true, newestFirst = false } = {}) {
  const parents = [{ id: 1, slug: 'ai-xuexi' }, { id: 2, slug: 'design' }];
  const children = [
    { id: 101, parentId: 1, slug: 'learn', sort: 3, visible: true },
    { id: 100, parentId: 1, slug: 'resource', sort: 1, visible },
    { id: 102, parentId: 2, slug: 'design-color-tools', sort: 1, visible: true },
    { id: 103, parentId: 2, slug: 'design-guide', sort: 2, visible: true },
  ];
  const calls = [];
  const ctx = {
    app: { model: { query }, Sequelize: { QueryTypes: { SELECT: 'SELECT' } } },
    service: { uied: {} }, logger: { warn() {} },
  };
  const service = new FrontendService(ctx);
  service.ensurePageShowBannerColumn = async () => {};
  service.ensureWebsiteCategoryTable = async () => {};
  service.getSortZeroNewFirstEnabled = async () => newestFirst;

  /** 根据查询条件返回测试数据，保留可见性和排序约束。 */
  async function query(sql, { replacements }) {
    calls.push({ sql, replacements });
    if (sql.includes('SELECT * FROM uied_page')) return [{ id: 1, slug: 'ai' }];
    if (sql.includes('INNER JOIN uied_page_category')) return parents;
    if (sql.includes('parent_id IN')) {
      expect(sql).toContain('is_delete = 0 AND is_show = 1');
      expect(sql).toContain('design-color-tools');
      expect(sql).toContain('ORDER BY parent_id ASC, sort ASC');
      return children.filter(child => replacements[0].includes(child.parentId)
        && child.visible && child.slug !== 'design-color-tools').sort((left, right) => left.sort - right.sort);
    }
    if (sql.includes('FROM uied_website w')) {
      expect(sql).toContain('w.is_delete = 0');
      expect(sql).toContain("w.status IN ('active', 'normal')");
      const selected = new Set(replacements.flat());
      return entries.flatMap((row, index) => [null, '', 'active', 'normal'].includes(row.status) && !row.deleted
        && [row.primary, ...row.secondary].some(id => selected.has(id)) ? [{
          id: index + 1, name: '站点' + index, categoryId: row.primary,
          isHot: 0, isFeatured: 0, isPinned: 0, sortOrder: 0, createdAt: row.createdAt || 0,
        }] : []).sort((left, right) =>
          (newestFirst ? right.createdAt - left.createdAt : 0) || right.id - left.id);
    }
    if (sql.includes('FROM uied_website_category')) {
      const [websiteIds, selectedIds] = replacements;
      return entries.flatMap((row, index) => websiteIds.includes(index + 1)
        ? row.secondary.filter(categoryId => selectedIds.includes(categoryId))
          .map(categoryId => ({ websiteId: index + 1, categoryId }))
        : []);
    }
    throw new Error('未覆盖的查询：' + sql);
  }

  return { service, calls };
}

/** 读取真实公开页面控制器返回的状态、首屏和响应头。 */
function seoFixture() {
  let row;
  const headers = new Map();
  const ctx = {
    app: {}, params: {}, set: (name, value) => headers.set(name, value), logger: { error() {} },
    service: { uied: {
      frontend: {
        getWebsiteDetail: async () => row,
        buildSeoTitle: title => title,
        buildWebsitePermalinkPath: (_settings, _id, slug) => '/website/' + slug,
      },
      setting: { get: async () => ({}), getSiteInfo: async () => ({}) },
      seoCenter: { resolveSiteOrigin: () => origin },
    } },
  };
  const seo = new WebsiteSeoService(ctx);
  seo.loadShell = async () => shell;
  ctx.service.uied.websiteSeo = seo;
  const controller = new FrontendController(ctx);
  return {
    /** 模拟后台提交最新记录或下架，再调用真实页面入口。 */
    async load(entry, idOrSlug) {
      row = entry;
      headers.clear();
      ctx.params.idOrSlug = idOrSlug;
      await controller.websitePage();
      return { status: ctx.status, body: ctx.body, headers };
    },
  };
}

describe('导航和详情回归属性', () => {
  it('首页合并直接与子分类关系，与逐站点参考集合一致且组内没有重复 ID', async () => {
    await fc.assert(fc.asyncProperty(collection, fc.boolean(), async (entries, visible) => {
      const { service, calls } = publicPageFixture(entries, { visible });
      const page = await service.getPageFullData('ai');
      expect(calls.filter(call => call.sql.includes('SELECT id, name, slug, parent_id'))).toHaveLength(1);
      const expectedGroups = [new Set(visible ? [1, 100, 101] : [1, 101]), new Set([2, 103])];
      expect(page.categories[0].subCategories.map(row => row.id)).toEqual(visible ? ['100', '101'] : ['101']);
      expect(page.categories[1].subCategories.map(row => row.id)).toEqual(['103']);
      page.categories.forEach((group, index) => {
        const expected = entries.flatMap((row, ordinal) =>
          !row.deleted && [null, '', 'active', 'normal'].includes(row.status)
            && [row.primary, ...row.secondary].some(id => expectedGroups[index].has(id))
            ? [String(ordinal + 1)] : []).reverse();
        expect(group.websites.map(row => row.id)).toEqual(expected);
      });
    }), { seed: 20261212, numRuns: 300 });
  });

  it('穷举单站点主分类、子分类和历史状态的公开成员资格', async () => {
    const statuses = [null, '', 'active', 'normal', 'draft', 'offline', 'failed'];
    for (const status of statuses) {
      for (const deleted of [false, true]) {
        for (const primary of [1, 100, 102, 999]) {
          for (const secondary of [[], [1], [100, 100], [101, 103], [102, 999]]) {
            const { service } = publicPageFixture([{ primary, secondary, status, deleted }]);
            const page = await service.getPageFullData('ai');
            const published = !deleted && statuses.slice(0, 4).includes(status);
            expect(page.categories[0].websites).toHaveLength(published
              && [primary, ...secondary].some(id => [1, 100, 101].includes(id)) ? 1 : 0);
            expect(page.categories[1].websites).toHaveLength(published
              && [primary, ...secondary].some(id => [2, 103].includes(id)) ? 1 : 0);
          }
        }
      }
    }
  });

  it('零排序网站聚合后仍保留开关指定的顺序，时间相同按 ID 倒序', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.nat(), { minLength: 2, maxLength: 20 }), fc.boolean(),
      async (times, newestFirst) => {
        const entries = times.map((createdAt, index) => ({
          primary: index % 2 ? 1 : 101, secondary: [1, 101], status: 'active', createdAt,
        }));
        const { service } = publicPageFixture(entries, { newestFirst });
        const page = await service.getPageFullData('ai');
        const expected = times.map((createdAt, index) => ({ createdAt, id: index + 1 }))
          .sort((left, right) => (newestFirst ? right.createdAt - left.createdAt : 0) || right.id - left.id);
        expect(page.categories[0].websites.map(row => row.id)).toEqual(expected.map(row => String(row.id)));
      }), { seed: 20261212, numRuns: 200, examples: [[[200, 100], true]] });
  });

  it('发布、更新、下架的首屏状态及 SEO 与当前内容一致', async () => {
    const token = fc.stringMatching(/^[a-z0-9]{1,18}$/);
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 50000 }), token, token, async (id, before, after) => {
      const { load } = seoFixture();
      const entry = { id: String(id), slug: 'tool-' + id, name: '工具' };
      const first = await load({ ...entry, seoTitle: '初稿' + before }, String(id));
      expect(first.status).toBe(200);
      expect(first.body).toContain('<title>初稿' + before + '</title>');
      const edit = { ...entry, seoTitle: '更新' + after, seoDescription: '简介' + after, detailContent: '<p>正文' + after + '</p>' };
      for (const identifier of [String(id), entry.slug]) {
        const current = await load(edit, identifier);
        expect(current.status).toBe(200);
        expect(current.headers.get('Cache-Control')).toContain('no-store');
        expect(current.headers.get('X-Uied-Website-Canonical')).toBe(origin + '/website/' + entry.slug);
        expect(current.body).toContain('<title>更新' + after + '</title>');
        expect(current.body).toContain('name="description" content="简介' + after + '"');
        expect(current.body).toContain('<p>正文' + after + '</p>');
        expect(current.body).not.toContain('初稿' + before);
      }
      const retired = await load(null, String(id));
      expect(retired.status).toBe(404);
      expect(retired.body).toContain('noindex,nofollow');
      expect(retired.headers.has('X-Uied-Website-Canonical')).toBe(false);
      expect(retired.body).not.toContain('更新' + after);
    }), { seed: 20261212, numRuns: 200 });
  });

  it('不同网络错误指纹均收敛成可读提示，不输出连接池和请求头诊断', () => {
    const scraper = Object.create(SeoScraperService.prototype);
    const errorCode = fc.constantFrom('connected: false', 'status -1', 'ETIMEDOUT', 'ECONNRESET', 'socket hang up');
    fc.assert(fc.property(errorCode, fc.nat(), (fingerprint, timeouts) => {
      const message = scraper.formatFetchError(
        new Error(fingerprint + ' agent status: {"timeoutSocketCount":' + timeouts + '} headers: {}'),
        'https://example.test/zh'
      );
      expect(message).toContain('目标站点 example.test 暂时无法连接');
      expect(message).not.toMatch(/timeoutSocketCount|agent status|headers/);
    }), { seed: 20261212, numRuns: 200 });
  });

  it('上游文章摘要保留正文词语，不带出模板变量或标签', () => {
    const service = Object.create(WordpressConfigService.prototype);
    const key = fc.stringMatching(/^[a-z][a-z0-9_]{0,24}$/);
    fc.assert(fc.property(key, key, key, (before, after, variable) => {
      const html = '<p>' + before + ' {{ siteConfig.' + variable + ' }}</p><p>'
        + '${runtimeConfig.public.' + variable + '} nuxtSiteConfig.' + variable + ' ' + after + '</p>';
      expect(service.toPlainText(html)).toBe(before + ' ' + after);
    }), { seed: 20261212, numRuns: 200 });
  });

  it('只提交截图 URL 时保留有效替代文字、说明和顺序，重复保存稳定', () => {
    const picture = fc.record({
      url: fc.stringMatching(/^\/uploads\/[a-z]{1,9}\.png$/),
      alt: fc.stringMatching(/^[a-z ]{1,25}$/),
      caption: fc.stringMatching(/^[a-z ]{1,30}$/),
    });
    fc.assert(fc.property(fc.uniqueArray(picture, { selector: item => item.url, maxLength: 12 }), pictures => {
      const previous = screenshotDetails(pictures);
      const urls = pictures.map(item => item.url).reverse();
      const first = storeScreenshots(urls, previous);
      const saved = screenshotDetails(first);
      expect(saved.map(item => item.url)).toEqual(urls);
      previous.reverse().forEach((item, index) => {
        expect(saved[index].alt || '').toBe(item.alt || '');
        expect(saved[index].caption || '').toBe(item.caption || '');
      });
      expect(storeScreenshots(urls, first)).toEqual(first);
    }), { seed: 20261212, numRuns: 200 });
  });
});

describe('固定链接往返', () => {
  it('React 和服务端生成一致，常用单段模板读回同一 ID，无变量模板回退 ID', async () => {
    const { generateWebsiteUrl } = await import('../../../../frontend/src/hooks/usePermalinkConfig.ts');
    const template = fc.constantFrom('overview', 'item-%id%.html', 'item-%slug%', '%name%', '%id%-%slug%', '%id%-%id%');
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 50000 }), fc.stringMatching(/^[a-z]{1,15}$/),
      fc.constantFrom('plain', 'id', 'name', 'custom'), template, async (value, slug, structure, customPattern) => {
        const permalink = { structure, customPattern };
        const id = String(value);
        const app = { Sequelize: { QueryTypes: { SELECT: 'SELECT' } }, model: {
          /** 仅当查找字段与生成的记录匹配时模拟命中。 */
          async query(sql, { replacements }) {
            const key = sql.includes('WHERE w.slug =') ? slug : id;
            return replacements[0] === key ? [{ id: value, name: '工具', slug }] : [];
          },
        } };
        const api = new FrontendService({ app, service: { uied: {} } });
        const path = api.buildWebsitePermalinkPath(permalink, value, slug);
        expect(generateWebsiteUrl(permalink, { id, slug })).toBe(path);
        if (structure === 'custom' && customPattern === 'overview') expect(path).toBe('/website/' + id);
        const record = await api.getWebsiteDetail(path.slice('/website/'.length), { seoOnly: true, permalink });
        expect(record?.id).toBe(id);
      }), { seed: 20261212, numRuns: 300, examples: [[1, 'a', 'custom', 'overview'], [2, 'b', 'custom', 'overview']] });
  });
});
