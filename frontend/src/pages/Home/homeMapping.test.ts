/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-05-03
 * @description 首页榜单映射逻辑单元测试
 */

import * as fc from 'fast-check';
import { resolveArticleBadges } from '../../components/DesignArticleGrid';
import { mapRankingBoardItemsForHome } from './index';

describe('首页榜单映射', () => {
  test('应优先使用后端 isFeatured 字段而不是固定前三条', () => {
    const result = mapRankingBoardItemsForHome([
      {
        key: 'editor_pick',
        title: '编辑精选',
        description: '',
        items: [
          { id: 1, name: 'A', description: '', url: 'https://a.test', isNew: false, isHot: false, isFeatured: false, tags: [] },
          { id: 2, name: 'B', description: '', url: 'https://b.test', isNew: false, isHot: false, isFeatured: false, tags: [] },
          { id: 3, name: 'C', description: '', url: 'https://c.test', isNew: false, isHot: false, isFeatured: false, tags: [] },
          { id: 4, name: 'D', description: '', url: 'https://d.test', isNew: false, isHot: false, isFeatured: true, tags: [] },
        ],
      },
    ]);

    expect(result.map(item => item.isFeatured)).toEqual([false, false, false, true]);
  });
});

test('48611ab9 运营标志从首页榜单到角标保持一致，与序号无关', () => {
  const flags = fc.record({ isFeatured: fc.boolean(), isNew: fc.boolean(), isHot: fc.boolean() });
  fc.assert(fc.property(fc.array(flags, { maxLength: 18 }), rows => {
    const items = rows.map((row, index) => ({
      ...row, id: String(index + 1), name: '站点', description: '', url: 'https://example.test', tags: [],
    }));
    const result = mapRankingBoardItemsForHome([{ key: 'editor_pick', title: '', description: '', items }]);
    expect(result).toHaveLength(items.length);
    result.forEach((item, index) => {
      const row = rows[index];
      const expected = [row.isFeatured && '官方', row.isHot && '热', row.isNew && '新'].filter(Boolean);
      expect(resolveArticleBadges(item).map(badge => badge.text)).toEqual(expected);
    });
  }), { seed: 20261212, numRuns: 100 });
});
