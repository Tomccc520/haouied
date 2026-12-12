/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import { resolveBannerSubmitHtmlContent } from '../../../admin/src/views/uied/banner/bannerForm.ts';

const require = createRequire(import.meta.url);
const Frontend = require('../../app/service/uied/frontend');
const Website = require('../../app/service/uied/website');
const Submission = require('../../app/service/uied/submission');
const Orders = require('../../app/controller/uied/submission');
const Posts = require('../../app/service/uied/wordpressConfig');
const Redirect = require('../../app/service/uied/seoCenter');
const Hot = require('../../app/service/uied/hotRecommendation');
const Banner = require('../../app/service/uied/banner');
const schema = require('../../app/util/navigationSchema');
const settings = { seed: 20261212, numRuns: 100 };
const token = fc.stringMatching(/^[a-z][a-z0-9]{0,15}$/);
const id = fc.integer({ min: 1, max: 99000 });

/** 只替代持久化层，保留服务、控制器及其真实结果包装。 */
function fixture(query = vi.fn(async () => [])) {
  return {
    app: { model: { query }, Sequelize: { QueryTypes: { SELECT: 'SELECT', RAW: 'RAW', UPDATE: 'UPDATE' } } },
    service: { uied: {} }, response: {}, logger: { warn: vi.fn(), error: vi.fn() },
  };
}

describe('分类、访问及统计', () => {
  it('48611ab9 递归筛选等于可达闭包，存在环、重复根或断开的分类也终止', async () => {
    const key = fc.integer({ min: 1, max: 12 });
    await fc.assert(fc.asyncProperty(fc.array(key), fc.array(fc.tuple(key, key)), async (roots, edges) => {
      const expected = new Set(roots);
      // 有 12 个顶点时，任一可达点都有长度不超过 11 的简单路径。
      for (let i = 0; i < 11; i++) {
        for (const [from, to] of edges) if (expected.has(from)) expected.add(to);
      }
      let calls = 0;
      const service = new Website(fixture(async (sql, { replacements: [parents] }) => {
        if (++calls > 12) throw new Error('遍历未收敛');
        expect(sql).toContain('is_delete = 0');
        return edges.filter(([from]) => parents.includes(from)).map(([, child]) => ({ id: child }));
      }));
      const result = await service.collectCategoryTreeIds(roots);
      expect(new Set(result)).toEqual(expected);
      expect(result).toHaveLength(expected.size);
    }), settings);
  });

  it('48611ab9 公开 ID、别名和自定义路径未命中时每次查询仍检查发布与删除条件', async () => {
    await fc.assert(fc.asyncProperty(id, token, async (value, slug) => {
      const ctx = fixture();
      const service = new Frontend(ctx);
      const permalink = { structure: 'custom', customPattern: 'tool-%id%.html' };
      for (const key of [String(value), slug, 'tool-' + value + '.html']) {
        expect(await service.getWebsiteDetail(key, { permalink })).toBeNull();
      }
      expect(ctx.app.model.query.mock.calls.length).toBeGreaterThanOrEqual(3);
      for (const [sql] of ctx.app.model.query.mock.calls) {
        expect(sql).toContain('w.is_delete = 0');
        expect(sql).toContain("w.status IN ('active', 'normal')");
      }
    }), settings);
  });

  it('48611ab9 / 69a626ef 不公开时无写入，公开点击只累加该站总数与日统计各一次', async () => {
    await fc.assert(fc.asyncProperty(id, fc.boolean(), async (value, visible) => {
      const calls = [];
      const service = new Website(fixture(async (sql, { replacements }) => {
        calls.push([sql, replacements]);
        return visible ? [{ id: value }] : [];
      }));
      service.recordWebsiteDailyClick = vi.fn();
      if (visible) {
        expect(await service.click(value)).toEqual({ success: true, websiteId: value });
        expect(calls[1][0]).toContain('click_count = click_count + 1');
        expect(service.recordWebsiteDailyClick).toHaveBeenCalledWith(value);
      } else {
        await expect(service.click(value)).rejects.toThrow('网站不存在');
      }
      expect(calls).toHaveLength(visible ? 2 : 1);
      expect(service.recordWebsiteDailyClick).toHaveBeenCalledTimes(Number(visible));
      for (const [sql, params] of calls) {
        expect(params).toEqual([value]);
        expect(sql).toContain("status IN ('active', 'normal')");
      }
    }), settings);
  });

  it('5ab0ea43 上海零点、月初及近 7 / 30 天起点采用同一日历，历史总量独立', async () => {
    const midnight = fc.integer({ min: 0, max: 7304 }).map(n => Date.UTC(2019, 11, 31, 16) + n * 86400000);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await fc.assert(fc.asyncProperty(midnight, fc.constantFrom(-1, 0, 1), fc.nat(), async (start, delta, total) => {
        const now = start + delta;
        vi.setSystemTime(now);
        /** 现代上海无夏令时，用 UTC 平移作为独立日历参照。 */
        const date = days => Number(new Date(now + 28800000 - days * 86400000).toISOString().slice(0, 10).replace(/-/g, ''));
        const month = Math.floor(date(0) / 100) * 100 + 1;
        const ctx = fixture();
        const service = new Website(ctx);
        const result = await service.getWebsiteClickSummary(7, total);
        expect(ctx.app.model.query.mock.calls[1][1].replacements)
          .toEqual([month, date(29), date(6), 7, Math.min(month, date(29))]);
        expect(result).toMatchObject({ hasRecentDailyMetrics: false, historicalTotalClicks: total });
        expect(new Frontend(ctx).resolveMetricDateLowerBound(7)).toBe(date(6));
      }), settings);
    } finally {
      vi.useRealTimers();
    }
  });

  it('5ab0ea43 同库并发共享建表任务，失败后可重试，不同模型独立', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.boolean(), { minLength: 2, maxLength: 20 }), async kinds => {
      const ctx = fixture(vi.fn().mockRejectedValueOnce(new Error('冷启动')).mockResolvedValue([]));
      const peers = kinds.map(kind => kind ? new Website(ctx) : new Frontend(ctx));
      for (const name of ['ensureWebsiteClickDailyTable', 'ensureWebsiteCategoryTable']) {
        if (name === 'ensureWebsiteClickDailyTable') {
          const failures = await Promise.allSettled(peers.map(peer => peer[name]()));
          expect(failures.every(row => row.status === 'rejected')).toBe(true);
        }
        await Promise.all(peers.map(peer => peer[name]()));
        await new Website(ctx)[name]();
        const other = fixture();
        await new Frontend(other)[name]();
        expect(other.app.model.query).toHaveBeenCalledTimes(1);
      }
      expect(ctx.app.model.query).toHaveBeenCalledTimes(3);
    }), settings);
  });

  it('补列遗漏任一字段时共享首次尝试，下轮只补失败项，成功后不重复执行', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 10 }), async position => {
      const present = new Set();
      let first = true;
      const ctx = fixture(vi.fn(async sql => {
        if (sql.startsWith('SHOW')) return [...present].map(Field => ({ Field }));
        if (first && present.size === position) {
          first = false;
          throw new Error('临时错误');
        }
        present.add(sql.split('`')[3]);
      }));
      await Promise.all([schema.ensurePageColumns(ctx), new Frontend(ctx).ensurePageShowBannerColumn()]);
      expect(present.size).toBe(10);
      await schema.ensurePageColumns(ctx);
      await schema.ensurePageColumns(ctx);
      expect(present.size).toBe(11);
      expect(ctx.app.model.query).toHaveBeenCalledTimes(14);
    }), settings);
  });
});

describe('投稿、推荐和运营配置', () => {
  it('48611ab9 公开轮询必须先验证非空凭证，再补单、重读，响应不暴露凭证', async () => {
    await fc.assert(fc.asyncProperty(token, fc.boolean(), fc.constantFrom('same', 'other', 'missing', 'blank'),
      async (key, exists, mode) => {
        let calls = 0;
        const ctx = fixture(async () => [{
          order_no: 'order', status_token: exists ? key : '', status: calls ? 'paid' : 'created',
        }]);
        ctx.query = { orderNo: 'order', statusToken: { same: ' ' + key + ' ', other: key + 'x', blank: ' ' }[mode] };
        const service = new Submission(ctx);
        ctx.service.uied.submission = service;
        service.ensurePayOrderTable = async () => {};
        service.reconcilePendingOrders = async () => { calls++; };
        await new Orders(ctx).payOrderStatus();
        const allowed = exists && mode === 'same';
        expect(calls).toBe(Number(allowed));
        expect(ctx.body.code).toBe(allowed ? 200 : 403);
        if (allowed) {
          expect(ctx.body.data.status).toBe('paid');
          expect(Object.keys(ctx.body.data).join()).not.toMatch(/token/i);
        } else expect(ctx.body.data).toBe('');
      }), settings);
  });

  it('e0e7edf6 服务附加项去重、倒置排期修正、重复保存稳定', () => {
    const service = new Submission(fixture());
    fc.assert(fc.property(fc.array(fc.constantFrom(' a ', 'a', 'b', '')), id, (addons, duration) => {
      const start = 1800000000;
      const result = service.normalizeServiceMeta({
        addons, bannerPositions: addons, bannerStartAt: start, bannerEndAt: start - duration,
      });
      expect(result.addons).toEqual([...new Set(addons.map(v => v.trim()).filter(Boolean))]);
      expect(result.bannerPositions).toEqual(result.addons);
      expect(result.bannerEndTime).toBe(start + 86400);
      expect(service.normalizeServiceMeta(result)).toEqual(result);
    }), settings);
  });

  it('5077a39d 后台 HTML 与文本原样经过提交和服务，切到图片不带入前值', () => {
    const service = new Banner(fixture());
    fc.assert(fc.property(fc.string(), fc.constantFrom('html', 'image', 'text'), (source, contentType) => {
      const htmlContent = resolveBannerSubmitHtmlContent(contentType, source);
      const payload = service.buildBannerPayload({ title: '广告', position: 'home', contentType, htmlContent });
      expect(payload.htmlContent).toBe(contentType === 'image' ? '' : source);
    }), settings);
  });

  it('5eeed1e6 / 75e3dbba 推荐绑定 ID 优先，快照保留运营说明，公开返回区分网站和推荐 ID', async () => {
    await fc.assert(fc.asyncProperty(id, token, token, async (websiteId, slug, description) => {
      const row = { id: websiteId, slug, name: '新标题', url: 'https://example.test/' + slug };
      const ctx = fixture(vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([{
        id: websiteId + 1, websiteId, websiteSlug: slug, visible: 1,
      }]));
      const service = new Hot(ctx);
      service.ensureWebsiteIdColumn = async () => {};
      const snapshot = await service.buildStoragePayload({ websiteId, description, url: 'https://old.test' });
      expect(ctx.app.model.query.mock.calls[0][1].replacements).toEqual([websiteId]);
      expect(snapshot).toMatchObject({ websiteId, description, name: row.name, url: row.url });
      expect((await service.getActive('all'))[0]).toMatchObject({ id: websiteId + 1, websiteId, websiteSlug: slug });
      expect(ctx.app.model.query.mock.calls[1][0]).toContain('w.id = hr.website_id');
    }), settings);
  });

  it('8c790ede 来源去重与实际匹配共享键，大小写及末尾斜线不改变跳转结果', () => {
    const service = new Redirect(fixture());
    fc.assert(fc.property(token, token, fc.boolean(), fc.boolean(), (source, q, preserveQuery, enabled) => {
      const path = '/' + source.toUpperCase() + '/';
      const rule = { from: '/' + source, to: '/next?a=1', enabled, type: 302, preserveQuery };
      expect(() => service.validateRedirectRules([rule, { ...rule, from: path }])).toThrow('来源路径已存在');
      expect(service.matchRedirectRule(path, 'b=' + q, { redirects: [rule] })).toEqual(enabled
        ? { matched: true, statusCode: 302, targetUrl: rule.to + (preserveQuery ? '&b=' + q : '') }
        : { matched: false });
    }), settings);
  });
});

describe('文章流选择和隔离', () => {
  it('6fe38916 标签源携带原分页与排序，兼容旧文章字段及缺少链接的记录', async () => {
    await fc.assert(fc.asyncProperty(id, id, fc.integer({ min: 1, max: 60 }), fc.constantFrom('asc', 'desc'),
      async (tagId, page, perPage, order) => {
        const service = new Posts(fixture());
        service.requestWordPressJson = vi.fn(async () => ({ data: { code: 0, data: {
          posts: [{ id: tagId, title: '文章', categories: [{ name: '设计' }], viewCount: page, commentCount: perPage }],
        } } }));
        const rows = await service.fetchPostsFromUiedOpenApi({
          tagId, page, perPage, order, config: { apiUrl: 'https://www.uied.cn/api/open/v1/posts' },
        });
        expect(service.requestWordPressJson).toHaveBeenCalledWith('https://www.uied.cn/api/content/tags/' + tagId + '/posts',
          { page, per_page: perPage, orderby: 'date', order });
        expect(rows[0]).toMatchObject({
          link: 'https://www.uied.cn/posts/' + tagId, category: '设计', viewCount: page, commentCount: perPage,
        });
      }), settings);
  });

  it('7e6cae8a 同参数合并并发，自动兜底内容不得串入显式来源或严格读取', async () => {
    await fc.assert(fc.asyncProperty(id, fc.integer({ min: 2, max: 16 }), fc.boolean(), async (tagId, count, overlap) => {
      const service = new Posts(fixture());
      service.getDefaultConfig = async () => ({ apiUrl: 'https://example.test/wp-json/wp/v2' });
      service.fetchPostsFromUiedApi = vi.fn(async () => []);
      service.fetchPostsFromBuiltinUiedOpenApi = vi.fn(async () => [{ id: tagId }]);
      const requests = Promise.all(Array.from({ length: count }, () => service.getPosts({ tagId })));
      if (!overlap) await requests;
      const explicit = service.getPosts({ tagId, source: 'uied' });
      const strict = service.getPosts({ tagId, strict: true });
      expect((await requests).every(rows => rows[0].id === tagId)).toBe(true);
      expect(await explicit).toEqual([]);
      expect(await strict).toEqual([]);
      expect(service.fetchPostsFromBuiltinUiedOpenApi).toHaveBeenCalledTimes(1);
      expect(service.fetchPostsFromUiedApi).toHaveBeenCalledTimes(3);
      expect(service.getPostsRuntimeStores().pending.size).toBe(0);
    }), { ...settings, examples: [[1, 2, false], [1, 2, true]] });
  });
});

describe('历史接口兼容', () => {
  it('1466c6c4 网站管理列表保持分页、排序与发布开关的字段映射', async () => {
    const status = fc.constantFrom('normal', 'active', 'disabled', 'draft', 'unchecked', 'failed');
    await fc.assert(fc.asyncProperty(id, status, fc.nat(), async (value, state, sortOrder) => {
      const service = new Website(fixture(async sql => {
        if (sql.includes('COUNT(*) as total')) return [{ total: 1 }];
        if (sql.includes('SELECT w.id, w.name')) {
          expect(sql).toContain('w.sort as sortOrder');
          return [{ id: value, status: state, sortOrder }];
        }
        return [];
      }));
      expect(await service.list({})).toMatchObject({
        count: 1, lists: [{ id: value, sortOrder, isActive: ['normal', 'active'].includes(state) }],
      });
    }), settings);
  });

  it('4a1b1820 / 0b28cd17 首页菜单按配置排序，字体与隐藏开关通过公开读取保留', async () => {
    const Setting = require('../../app/service/uied/setting');
    const items = fc.array(fc.record({ slug: token, sort: fc.integer(), visible: fc.boolean() }), { minLength: 1 });
    await fc.assert(fc.asyncProperty(items, token, async (navSwitchItems, fontFamily) => {
      const service = new Setting(fixture());
      service.getSiteInfo = service.getPublicAuthConfig = async () => ({});
      service.getMany = async () => ({ homepageConfig: { navSwitchItems }, appearanceConfig: { fontFamily } });
      const result = await service.getPublicSettings();
      expect(result.appearance.fontFamily).toEqual(fontFamily);
      service.getMany = async () => ({});
      expect((await service.getPublicSettings()).appearance.fontFamily)
        .toBe('Lexend, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif');
      expect(result.homepage.navSwitchItems.map(({ slug, sort, visible }) => ({ slug, sort, visible })))
        .toEqual(navSwitchItems.slice().sort((a, b) => a.sort - b.sort));
    }), settings);
  });

  it('6451fdd1 / ab2f642b / d85e6b7b 搜索、文章与互动入口按方法登记，公开读取可匿名到达下一层', async () => {
    const tokenAuth = require('../../app/middleware/auth')({});
    const register = require('../../app/router/frontend');
    const controller = require('../../app/controller/uied/frontend').prototype;
    const handlers = new Map();
    /** 记录实际路由注册时选用的末端处理函数。 */
    const bind = method => (path, ...actions) => handlers.set(method + ' ' + path, actions.at(-1));
    register({
      controller: { uied: { frontend: controller, submission: Orders.prototype, aiConfig: {} } },
      router: { get: bind('GET'), post: bind('POST'), delete: bind('DELETE') },
      middleware: { frontendResponseNormalizer: vi.fn(), commercialLegacyRouteGuard: vi.fn(), commercialFeatureGuard: vi.fn() },
    });
    const paths = [
      ['GET', '/api/search', 'globalSearch'], ['POST', '/api/search/advanced', 'advancedSearch'],
      ['GET', '/api/search/hot', 'hotSearches'], ['GET', '/api/search/suggestions', 'searchSuggestions'],
      ['GET', '/api/articles', 'articles'], ['GET', '/articles', 'articles'],
      ['GET', '/api/articles/:slug', 'articleDetail'], ['GET', '/articles/:slug', 'articleDetail'],
      ['GET', '/api/articles/meta/tags', 'articleTags'], ['GET', '/articles/meta/categories', 'articleCategories'],
      ['GET', '/api/websites/:id/comments', 'websiteComments'], ['POST', '/api/websites/:id/rate', 'websiteRate'],
      ['POST', '/api/websites/:id/favorite', 'websiteFavoriteAdd'], ['DELETE', '/api/websites/:id/favorite', 'websiteFavoriteDel'],
    ];
    for (const [method, path, key] of paths) {
      expect(handlers.get(method + ' ' + path)).toBeTypeOf('function');
      expect(handlers.get(method + ' ' + path)).toBe(controller[key]);
    }
    await fc.assert(fc.asyncProperty(fc.constantFrom(...paths.filter(([method]) => method === 'GET')), token, id,
      async ([method, path], slug, value) => {
        const ctx = fixture();
        ctx.method = method;
        ctx.request = { header: {}, path: path.replace(':slug', slug).replace(':id', String(value)) };
        const next = vi.fn();
        await tokenAuth(ctx, next);
        expect(next).toHaveBeenCalledTimes(1);
      }), settings);
  });

  it('92973d66 热榜网络异常只对指定证书错误按显式开关重试一次', async () => {
    const DailyHot = require('../../app/service/uied/dailyHot');
    const reason = fc.constantFrom('certificate has expired', 'self signed certificate', 'timeout', 'HTTP 404');
    await fc.assert(fc.asyncProperty(reason, fc.boolean(), id, async (error, allow, timeout) => {
      const ctx = fixture();
      ctx.curl = vi.fn().mockRejectedValue(new Error(error));
      await expect(new DailyHot(ctx).doProviderRequest('https://example.test', timeout, allow)).rejects.toThrow(error);
      expect(ctx.curl).toHaveBeenCalledTimes(allow && error.includes('certificate') ? 2 : 1);
    }), settings);
  });

  it('五处入口都能解析后台保存的标签，别名、顺序、去重及异常数据一致', () => {
    const ctx = fixture();
    const website = new Website(ctx);
    const frontend = new Frontend(ctx);
    const controller = new (require('../../app/controller/uied/frontend'))(ctx);
    const hot = new Hot(ctx);
    const search = new (require('../../app/service/uied/search'))(ctx);
    const tags = fc.array(fc.constantFrom(' 设计 ', 'constructor', '官方', 'weight:推荐', 'recommend',
      'enterprise', '企业认证', 'weight:official', 'weight:unknown', ''));
    fc.assert(fc.property(tags, values => {
      const saved = website.buildStoredWebsiteTags(values, []);
      const expected = website.parseWebsiteTagBundle(values);
      expect(website.buildStoredWebsiteTags(saved, [])).toEqual(saved);
      expect(expected.weightTags.every(key => ['official', 'recommended', 'enterprise_verified'].includes(key))).toBe(true);
      if (values.includes('constructor')) expect(expected.tags).toContain('constructor');
      for (const input of [saved, JSON.stringify(saved)]) {
        for (const service of [frontend, controller, website, hot]) {
          expect(service.parseWebsiteTagBundle(input)).toEqual(expected);
        }
        expect(search.parseTagBundle(input)).toEqual(expected);
      }
    }), settings);
    expect(frontend.parseWebsiteTagBundle('{}')).toEqual({ tags: [], weightTags: [] });
    expect(search.parseTagBundle('官方，设计')).toEqual({ tags: ['设计'], weightTags: ['official'] });
    expect(search.parseTagBundle(123)).toEqual({ tags: ['123'], weightTags: [] });
  });
});

describe('历史库字段与组合筛选', () => {
  it('f1021ce4 / f26a9ca3 个人中心只读取可用列，缺少邮箱或手机时仍返回状态', async () => {
    const User = require('../../app/service/user');
    await fc.assert(fc.asyncProperty(id, fc.subarray(['password', 'mobile', 'email']), async (uid, columns) => {
      const ctx = fixture(vi.fn(async () => columns.map(COLUMN_NAME => ({ COLUMN_NAME }))));
      ctx.model = ctx.app.model;
      ctx.model.User = { findOne: vi.fn(async ({ attributes }) => Object.fromEntries(attributes.map(k => [k, 'x']))) };
      const service = new User(ctx);
      service.getUserSecurityRow = async () => null;
      const status = await service.twoFactorStatus(uid);
      expect(ctx.model.User.findOne).toHaveBeenCalledWith({
        where: { id: uid, isDelete: 0 }, attributes: ['id', ...columns.filter(c => c !== 'password')],
      });
      expect(status).toMatchObject({ hasEmail: columns.includes('email'), hasMobile: columns.includes('mobile') });
      expect(ctx.model.query).toHaveBeenCalledTimes(1);
    }), settings);
  });

  it('ab2f642b 只在结构兼容错误时降级，保留分页且不吞掉其他错误', async () => {
    const Article = require('../../app/service/uied/article');
    const known = ['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR', 'ER_CANT_AGGREGATE_2COLLATIONS'];
    await fc.assert(fc.asyncProperty(id, id, fc.constantFrom(...known, 'ETIMEOUT'), fc.boolean(),
      async (page, pageSize, code, atCount) => {
        const failure = Object.assign(new Error('数据库错误'), { original: { code } });
        const service = new Article(fixture(async sql => {
          if (sql.includes('information_schema')) return [];
          if (!atCount && sql.includes('COUNT(')) return [{ total: 1 }];
          throw failure;
        }));
        const result = service.list({ page, pageSize });
        if (known.includes(code)) await expect(result).resolves.toEqual({ lists: [], count: 0, page, pageSize });
        else await expect(result).rejects.toBe(failure);
      }), settings);
  });

  it('文章关键词与状态、分类、标签同时筛选时，计数和列表参数按占位符顺序绑定', async () => {
    const Article = require('../../app/service/uied/article');
    const names = ['category_id', 'categoryId', 'cate_id'];
    await fc.assert(fc.asyncProperty(fc.subarray(names), token, id, id, fc.constantFrom('published', 'draft'),
      async (columns, keyword, categoryId, tagId, status) => {
        const calls = [];
        const service = new Article(fixture(async (sql, { replacements }) => {
          if (sql.includes('information_schema')) return columns.map(COLUMN_NAME => ({ COLUMN_NAME })).reverse();
          if (sql.includes('FROM uied_article_category')) return [{ name: '设计' }];
          calls.push({ sql, replacements });
          return sql.includes('COUNT(') ? [{ total: 0 }] : [];
        }));
        await service.list({ categoryId, keyword, tagId, status });
        expect(calls).toHaveLength(2);
        const column = columns.length ? '`' + columns[0] + '`' : 'category';
        const term = '%' + keyword + '%';
        const args = [0, status, columns.length ? categoryId : '设计', tagId, term, term];
        for (const { sql } of calls) {
          expect(sql).toContain('AND status = ? AND ' + column + ' = ? AND EXISTS');
          expect(sql.indexOf('tr.tag_id = ?')).toBeLessThan(sql.indexOf('title LIKE ?'));
        }
        expect(calls[0].replacements).toEqual(args);
        expect(calls[1].replacements).toEqual([...args, 15, 0]);
      }), settings);
  });
});

vi.mock('@/utils/request', () => ({ default: { post: vi.fn(), get: vi.fn() } }));

describe('管理端历史补丁', () => {
  it('2603d3b9 真实后台接口使用 POST 传递原始网址，控制器从请求体读取', async () => {
    const { uiedSeoScraperFetch } = await import('../../../admin/src/api/uied.ts');
    const { default: request } = await import('@/utils/request');
    const Scraper = require('../../app/controller/uied/seoScraper');
    await fc.assert(fc.asyncProperty(token, id, async (path, n) => {
      const url = 'https://example.test/' + path + '?a=' + n + '&b=3';
      request.post.mockClear();
      await uiedSeoScraperFetch({ url });
      expect(request.get).not.toHaveBeenCalled();
      expect(request.post).toHaveBeenCalledTimes(1);
      expect(request.post).toHaveBeenCalledWith({ url: '/uied/seoScraper/fetch', params: { url } });
      const ctx = fixture();
      ctx.request = { body: request.post.mock.calls[0][0].params };
      ctx.service.uied.seoScraper = { fetch: vi.fn(async () => ({ url })) };
      await new Scraper(ctx).fetch();
      expect(ctx.service.uied.seoScraper.fetch).toHaveBeenCalledWith(url);
      expect(ctx.body.code).toBe(200);
    }), settings);
  });

  it('a1f4e2f3 编辑广告不插入，新旧分组只更新当前项，缺失记录拒绝写入', async () => {
    const locations = fc.array(fc.constantFrom('home', 'footer', 'detail', 'detail_top'), { minLength: 1 });
    await fc.assert(fc.asyncProperty(id, fc.constantFrom('', 'multi:banner:', 'batch:page_banner:'), locations, fc.boolean(),
      async (value, prefix, positionList, exists) => {
        const group = prefix ? prefix + value : '';
        const ctx = fixture(vi.fn(async sql => {
          if (sql.startsWith('SELECT *')) return exists ? [{ id: value, old_id: group }] : [];
          if (sql.startsWith('SELECT id')) return [{ id: value }, { id: value + 1 }];
          return [];
        }));
        const result = new Banner(ctx).edit({ id: value, title: '编辑', positionList });
        if (!exists) {
          await expect(result).rejects.toThrow('广告不存在或已删除');
          expect(ctx.app.model.query).toHaveBeenCalledTimes(1);
          return;
        }
        await result;
        const writes = ctx.app.model.query.mock.calls.filter(([sql]) => !sql.startsWith('SELECT'));
        expect(writes).toHaveLength(group ? 2 : 1);
        expect(writes[0][0]).toContain('UPDATE uied_banner SET old_id');
        expect(writes[0][1].replacements.at(-1)).toBe(value);
        expect(writes[0][1].replacements[9]).toBe([...new Set(positionList)].join(','));
        if (group) {
          expect(writes[1][0]).toContain('WHERE old_id = ? AND id <> ?');
          expect(writes[1][1].replacements.slice(-2)).toEqual([group, value]);
        }
      }), settings);
  });

  it('b93ac0eb AI 开关兼容两种字段名，关闭值不会被丢弃，缺省字段不改写', async () => {
    const AiController = require('../../app/controller/uied/aiConfig');
    const AiService = require('../../app/service/uied/aiConfig');
    const flag = fc.constantFrom([0, 0], [false, 0], ['false', 0], ['off', 0], ['yes', 1], [1, 1], [true, 1], [' ON ', 1]);
    await fc.assert(fc.asyncProperty(id, flag, fc.boolean(), async (value, [input, expected], legacy) => {
      const ctx = fixture();
      ctx.request = { body: { id: value, [legacy ? 'is_enabled' : 'enabled']: input } };
      ctx.service.uied.aiConfig = new AiService(ctx);
      await new AiController(ctx).edit();
      expect(ctx.body.code).toBe(200);
      expect(ctx.app.model.query).toHaveBeenCalledTimes(1);
      const [sql, { replacements }] = ctx.app.model.query.mock.calls[0];
      expect(sql).toContain('SET is_enabled = ?, update_time = ? WHERE id = ?');
      expect(replacements).toEqual([expected, expect.any(Number), value]);
    }), settings);
  });

  it('e1a3083f 连接测试保留指定模型、推理开关、推理模型和预算', async () => {
    const AiController = require('../../app/controller/uied/aiConfig');
    await fc.assert(fc.asyncProperty(token, token, fc.boolean(), fc.nat(), async (model, reasoningModel, enabled, budget) => {
      const ctx = fixture();
      ctx.request = { body: { model, provider: 'test', api_key: 'fixture', api_url: 'https://example.test',
        reasoning_model: reasoningModel, reasoning_enabled: Number(enabled), thinking_budget: budget } };
      const testConnection = vi.fn(async () => ({ success: true }));
      ctx.service.uied.aiConfig = { testConnection };
      await new AiController(ctx).test();
      expect(testConnection).toHaveBeenCalledWith('test', 'fixture', 'https://example.test', {
        model, reasoningEnabled: enabled, reasoningModel, thinkingBudget: budget,
      });
      expect(ctx.body.code).toBe(200);
    }), settings);
  });

  it('高级配置显式清空、关闭或归零时保留其他配置和其他模型', async () => {
    const AiService = require('../../app/service/uied/aiConfig');
    const changes = fc.constantFrom({ modelPreset: '' }, { reasoningEnabled: false }, { reasoningModel: '' }, { thinkingBudget: 0 });
    await fc.assert(fc.asyncProperty(id, token, changes, async (value, model, patch) => {
      const previous = { modelPreset: model, reasoningEnabled: true, reasoningModel: model, thinkingBudget: 1000 };
      const map = { [value]: previous, [value + 1]: previous };
      const ctx = fixture(vi.fn(async sql => sql.startsWith('SELECT') ? [{ value: JSON.stringify(map) }] : []));
      await new AiService(ctx).edit({ id: value, ...patch });
      expect(ctx.app.model.query).toHaveBeenCalledTimes(3);
      const [sql, { replacements }] = ctx.app.model.query.mock.calls[2];
      expect(sql).toContain('INSERT INTO uied_site_setting');
      expect(JSON.parse(replacements[1])).toEqual({ ...map, [value]: { ...previous, ...patch } });
    }), settings);
  });
});

describe('内容侧网址回归', () => {
  it('转义分隔符只给出逐项预览，渠道、参数顺序、编码、哈希与输入保持原样', async () => {
    const { previewWebsiteUrl, previewImportUrls } = await import('../../../../scripts/website-url.mjs');
    const service = new Website(fixture());
    const entity = fc.constantFrom('&amp;', '&amp;amp;', '&AMP;');
    const encoded = fc.constantFrom('x+y', '%2B%20%2f', 'a%26amp%3Bb', 'a,b;c', 'x%3D1%26y%3D2', 'a=b', '');
    await fc.assert(fc.asyncProperty(token, entity, encoded, async (channel, bad, data) => {
      const head = 'https://example.test/p?channel=' + channel + '&u=' + data;
      const tail = 'pro_t=max&u=2&empty=&ref=%26amp%3B#frag?x=1&amp;untouched=9';
      const original = head + bad + tail;
      const suggested = head + '&' + tail;
      const other = 'https://other.test/a?x=1&b=2';
      const batch = original + '\r\n' + other + ' ' + original;
      const preview = previewWebsiteUrl(original);
      expect(preview).toEqual({ original, suggested, parameters: [{ before: bad.slice(1) + 'pro_t', after: 'pro_t' }] });
      expect(new URL(original).searchParams.get('pro_t')).toBeNull();
      expect(new URL(suggested).searchParams.get('pro_t')).toBe('max');
      expect(previewWebsiteUrl(suggested)).toBeUndefined();
      expect(previewImportUrls(batch)).toEqual([{ ...preview, start: 0 }, { ...preview, start: batch.lastIndexOf(original) }]);
      expect(service.normalizeBatchImportUrls(batch)).toEqual([original, other]);
      expect(service.normalizeBatchImportUrls([original, suggested])).toEqual([original, suggested]);
    }), { ...settings, numRuns: 300 });
    expect(service.normalizeBatchImportUrls('one.test,two.test; three.test https://four.test/'))
      .toEqual(['https://one.test/', 'https://two.test/', 'https://three.test/', 'https://four.test/']);
    for (const raw of ['/a&amp;b=x?u=1', '/p#t?x=1&amp;y=2', '/?x=%26amp%3Ba%3D1', '/?x=1&amp;word', '/?amp;x=1']) {
      expect(previewWebsiteUrl(raw)).toBeUndefined();
    }
    expect(previewWebsiteUrl('/?x=1&amp;pro_t=max&amp;amp;channel=3#z').suggested).toBe('/?x=1&pro_t=max&channel=3#z');
  });
});
