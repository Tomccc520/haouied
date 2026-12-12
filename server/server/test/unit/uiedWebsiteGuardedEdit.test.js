/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-11
 */

import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const WebsiteService = require('../../app/service/uied/website');
const QueryTypes = { SELECT: 'SELECT', UPDATE: 'UPDATE' };

/** 用可观察的事务和行快照验证编辑接口的并发保护。 */
function serviceFixture(existing) {
  const transaction = { id: 'transaction' };
  const model = {
    transaction: vi.fn(callback => callback(transaction)),
    query: vi.fn(async (_sql, options) => options.type === QueryTypes.SELECT ? [existing] : []),
  };
  const service = new WebsiteService({
    app: { model, Sequelize: { QueryTypes } },
    service: { uied: { websiteTrafficMetric: { getByWebsiteId: async () => null } } },
  });
  return { service, model, transaction };
}

describe('网址批量补丁版本校验', () => {
  it('后台详情给出的版本可以用于同一记录的带校验编辑', async () => {
    const { service } = serviceFixture({ id: 96, seo_title: '现用标题', status: 'active' });
    service.getWebsiteClickSummary = async () => ({});
    service.getWebsiteCategoryIdMap = async () => new Map();
    const response = await service.detail(96);
    expect(response.editRevision).toMatch(/^[a-f0-9]{64}$/);
    await expect(service.edit({ id: 96, seoTitle: '新标题', expectedRevision: response.editRevision }))
      .resolves.toMatchObject({ id: 96, guarded: true });
  });

  it('编辑前持有行锁，部分更新同一事务中的现存记录', async () => {
    const existing = { id: 5, seo_title: '旧标题', detail_content: '保留正文', click_count: 1 };
    const { service, model, transaction } = serviceFixture(existing);
    const expectedRevision = service.editRevision(existing);
    existing.click_count++;
    await expect(service.edit({ id: 5, seoTitle: '新标题', expectedRevision })).resolves.toEqual({
      id: 5, seoTitle: '新标题', guarded: true,
    });
    expect(model.transaction).toHaveBeenCalledTimes(1);
    expect(model.query).toHaveBeenNthCalledWith(1, expect.stringContaining('FOR UPDATE'), {
      replacements: [5], type: 'SELECT', transaction,
    });
    const [sql, options] = model.query.mock.calls[1];
    expect(sql).toContain('seo_title = ?');
    expect(sql).not.toContain('detail_content');
    expect(options.transaction).toBe(transaction);
  });

  it('锁定记录后发现字段已改，返回 409 并保留现值', async () => {
    const existing = { id: 5, seo_title: '旧标题' };
    const { service, model } = serviceFixture(existing);
    const expectedRevision = service.editRevision(existing);
    existing.seo_title = '另一处刚刚保存的版本';
    await expect(service.edit({ id: 5, seoTitle: '计划内容', expectedRevision })).rejects.toMatchObject({ status: 409 });
    expect(model.query).toHaveBeenCalledTimes(1);
  });
});
