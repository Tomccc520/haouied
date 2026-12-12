/**
 * @file useDebouncedSearch.test.ts
 * @description 前端用户界面组件
 * @author Tomda
 * @copyright 版权所有 (c) 2026 UIED技术团队
 * @website https://fsuied.com
 * @license MIT
 * @version 1.0.0
 */

import * as fc from 'fast-check';
import { act, renderHook } from '@testing-library/react';
import { useDebouncedSearch } from './useDebouncedSearch';

/**
 * Property Tests for Search Functionality
 * 
 * Property 6: 搜索结果相关性
 * Property 7: 防抖请求合并
 * 
 * **Validates: Requirements 9.1, 9.2, 9.4**
 */

// 模拟搜索结果接口
interface MockSearchResult {
  id: string;
  name: string;
  description: string;
  tags: string[];
}

/**
 * 高亮关键词函数（与后端实现一致）
 */
function highlightKeyword(text: string, keyword: string): { original: string; highlights: Array<{ fragment: string; matchStart: number; matchEnd: number }> } {
  if (!text || !keyword) {
    return { original: text || '', highlights: [] };
  }
  
  const lowerText = text.toLowerCase();
  const lowerKeyword = keyword.toLowerCase();
  const highlights: Array<{ fragment: string; matchStart: number; matchEnd: number }> = [];
  let startIndex = 0;
  
  while (true) {
    const index = lowerText.indexOf(lowerKeyword, startIndex);
    if (index === -1) break;
    
    const contextStart = Math.max(0, index - 20);
    const contextEnd = Math.min(text.length, index + keyword.length + 20);
    const fragment = text.substring(contextStart, contextEnd);
    
    highlights.push({
      fragment,
      matchStart: index - contextStart,
      matchEnd: index - contextStart + keyword.length,
    });
    
    startIndex = index + 1;
  }
  
  return { original: text, highlights };
}

/**
 * 计算相关性分数（与后端实现一致）
 */
function calculateRelevanceScore(item: MockSearchResult, keyword: string): number {
  const lowerKeyword = keyword.toLowerCase();
  let score = 0;
  
  if (item.name) {
    const lowerName = item.name.toLowerCase();
    if (lowerName === lowerKeyword) {
      score += 100;
    } else if (lowerName.startsWith(lowerKeyword)) {
      score += 50;
    } else if (lowerName.includes(lowerKeyword)) {
      score += 30;
    }
  }
  
  if (item.description && item.description.toLowerCase().includes(lowerKeyword)) {
    score += 10;
  }
  
  for (const tag of item.tags) {
    if (tag.toLowerCase().includes(lowerKeyword)) {
      score += 5;
    }
  }
  
  return score;
}

/**
 * 模拟搜索函数
 */
function mockSearch(items: MockSearchResult[], query: string): MockSearchResult[] {
  if (!query.trim()) return [];
  
  const lowerQuery = query.toLowerCase();
  
  return items.filter(item => 
    item.name.toLowerCase().includes(lowerQuery) ||
    item.description.toLowerCase().includes(lowerQuery) ||
    item.tags.some(tag => tag.toLowerCase().includes(lowerQuery))
  );
}

describe('Search Functionality - Property Tests', () => {
  // 生成器：搜索结果项
  const searchResultArb = fc.record({
    id: fc.uuid(),
    name: fc.string({ minLength: 1, maxLength: 50 }),
    description: fc.string({ minLength: 0, maxLength: 200 }),
    tags: fc.array(fc.string({ minLength: 1, maxLength: 20 }), { minLength: 0, maxLength: 5 }),
  });

  // 生成器：搜索结果列表
  const searchResultsArb = fc.array(searchResultArb, { minLength: 0, maxLength: 20 });

  // 生成器：搜索关键词
  const searchKeywordArb = fc.string({ minLength: 1, maxLength: 30 })
    .filter(s => s.trim().length > 0);

  // 生成器：防抖延迟时间
  const debounceDelayArb = fc.integer({ min: 100, max: 500 });

  describe('Property 6: 搜索结果相关性', () => {
    /**
     * Property 6.1: 搜索结果必须包含搜索关键词
     * 
     * *For any* 搜索查询，返回结果中的每个条目应至少在name、description或tags中包含搜索关键词
     */
    test('搜索结果必须在name、description或tags中包含关键词', () => {
      fc.assert(
        fc.property(
          searchResultsArb,
          searchKeywordArb,
          (items, keyword) => {
            const results = mockSearch(items, keyword);
            const lowerKeyword = keyword.toLowerCase();
            
            // 验证每个结果都包含关键词
            for (const result of results) {
              const nameMatch = result.name.toLowerCase().includes(lowerKeyword);
              const descMatch = result.description.toLowerCase().includes(lowerKeyword);
              const tagMatch = result.tags.some(tag => tag.toLowerCase().includes(lowerKeyword));
              
              expect(nameMatch || descMatch || tagMatch).toBe(true);
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    /**
     * Property 6.2: 相关性分数排序正确性
     * 
     * 完全匹配名称的结果应该排在前面
     */
    test('完全匹配名称的结果应该有最高分数', () => {
      fc.assert(
        fc.property(
          searchKeywordArb,
          (keyword) => {
            // 创建测试数据：一个完全匹配，一个部分匹配
            const exactMatch: MockSearchResult = {
              id: '1',
              name: keyword,
              description: 'some description',
              tags: [],
            };
            
            const partialMatch: MockSearchResult = {
              id: '2',
              name: `prefix ${keyword} suffix`,
              description: 'some description',
              tags: [],
            };
            
            const exactScore = calculateRelevanceScore(exactMatch, keyword);
            const partialScore = calculateRelevanceScore(partialMatch, keyword);
            
            // 完全匹配应该有更高的分数
            expect(exactScore).toBeGreaterThan(partialScore);
          }
        ),
        { numRuns: 100 }
      );
    });

    /**
     * Property 6.3: 名称匹配优先于描述匹配
     * 
     * Note: We use keywords that won't accidentally match "xyz" placeholder text
     */
    test('名称匹配应该比描述匹配有更高分数', () => {
      fc.assert(
        fc.property(
          // Use keywords that are at least 3 chars and won't match our placeholder text
          fc.string({ minLength: 3, maxLength: 20 })
            .filter(s => {
              const trimmed = s.trim().toLowerCase();
              return trimmed.length >= 3 && 
                     !trimmed.includes('xyz') && 
                     !'xyz'.includes(trimmed) &&
                     !trimmed.includes('abc') &&
                     !'abc'.includes(trimmed);
            }),
          (keyword) => {
            // Use placeholder text that won't contain the keyword
            const nameMatch: MockSearchResult = {
              id: '1',
              name: `contains ${keyword} here`,
              description: 'xyz abc 123', // Placeholder that won't match most keywords
              tags: [],
            };
            
            const descMatch: MockSearchResult = {
              id: '2',
              name: 'xyz abc 123', // Placeholder that won't match most keywords
              description: `contains ${keyword} here`,
              tags: [],
            };
            
            const nameScore = calculateRelevanceScore(nameMatch, keyword);
            const descScore = calculateRelevanceScore(descMatch, keyword);
            
            // Name match (30 points) should be greater than description match (10 points)
            expect(nameScore).toBeGreaterThan(descScore);
          }
        ),
        { numRuns: 100 }
      );
    });

    /**
     * Property 6.4: 空查询返回空结果
     */
    test('空查询应该返回空结果', () => {
      fc.assert(
        fc.property(
          searchResultsArb,
          (items) => {
            const emptyResults = mockSearch(items, '');
            const whitespaceResults = mockSearch(items, '   ');
            
            expect(emptyResults).toEqual([]);
            expect(whitespaceResults).toEqual([]);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('真实防抖 Hook', () => {
    beforeEach(() => { jest.useFakeTimers(); });
    afterEach(() => { jest.useRealTimers(); });

    test('窗口内只执行最后一次，跨窗口分别执行，清除可取消定时器', async () => {
      await fc.assert(fc.asyncProperty(debounceDelayArb, fc.integer({ min: 2, max: 6 }), async (delay, count) => {
        const searchFn = jest.fn(async (value: string) => [value]);
        const hook = renderHook(() => useDebouncedSearch({ delay, searchFn: input => searchFn(input) }));
        try {
          for (let i = 1; i <= count; i++) act(() => hook.result.current.setQuery(String(i)));
          await act(async () => { jest.advanceTimersByTime(delay - 1); });
          expect(searchFn).not.toHaveBeenCalled();
          await act(async () => { jest.advanceTimersByTime(1); });
          expect(searchFn).toHaveBeenCalledWith(String(count));
          act(() => hook.result.current.setQuery('next'));
          await act(async () => { jest.advanceTimersByTime(delay); });
          expect(hook.result.current.results).toEqual(['next']);
          act(() => hook.result.current.setQuery('cancel'));
          act(() => hook.result.current.clear());
          await act(async () => { jest.advanceTimersByTime(delay); });
          expect(searchFn).toHaveBeenCalledTimes(2);
        } finally {
          hook.unmount();
        }
      }), { seed: 20261212, numRuns: 100, includeErrorInReport: true });
    });

    test('同毫秒发起立即检索，旧回执不能覆盖新值或清空操作，也不能重复发送', async () => {
      await fc.assert(fc.asyncProperty(fc.boolean(), fc.boolean(), async (clear, fail) => {
        let resolve!: (data: string[]) => void;
        let reject!: (error: Error) => void;
        const pending = new Promise<string[]>((ok, bad) => { resolve = ok; reject = bad; });
        const searchFn = jest.fn(async (value: string) => value === 'old' ? pending : [value]);
        const hook = renderHook(() => useDebouncedSearch({ searchFn }));
        try {
          act(() => { void hook.result.current.searchImmediately('old'); });
          await act(async () => { await hook.result.current.searchImmediately('new'); });
          if (clear) act(() => hook.result.current.clear());
          await act(async () => { if (fail) reject(new Error('旧错误')); else resolve(['old']); });
          expect(hook.result.current.results).toEqual(clear ? [] : ['new']);
          expect(hook.result.current.error).toBeNull();
          await act(async () => { jest.advanceTimersByTime(300); });
          expect(searchFn).toHaveBeenCalledTimes(2);
        } finally {
          hook.unmount();
        }
      }), { seed: 20261212, numRuns: 12, includeErrorInReport: true });
    });
  });

  describe('Highlight Functionality', () => {
    /**
     * 高亮功能测试：确保高亮片段包含关键词
     */
    test('高亮片段应该包含搜索关键词', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 10, maxLength: 100 }),
          fc.string({ minLength: 1, maxLength: 10 }),
          (text, keyword) => {
            // 确保text包含keyword
            const textWithKeyword = `${text} ${keyword} ${text}`;
            const result = highlightKeyword(textWithKeyword, keyword);
            
            // 每个高亮片段都应命中关键词（空数组时 every 为 true）
            const allHighlightsMatch = result.highlights.every((highlight) => {
              const matchedText = highlight.fragment.substring(
                highlight.matchStart,
                highlight.matchEnd
              );
              return matchedText.toLowerCase() === keyword.toLowerCase();
            });
            expect(allHighlightsMatch).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    /**
     * 高亮功能测试：空输入应该返回空高亮
     */
    test('空输入应该返回空高亮', () => {
      fc.assert(
        fc.property(
          fc.string(),
          (text) => {
            const emptyKeywordResult = highlightKeyword(text, '');
            const emptyTextResult = highlightKeyword('', 'keyword');
            
            expect(emptyKeywordResult.highlights).toEqual([]);
            expect(emptyTextResult.highlights).toEqual([]);
          }
        ),
        { numRuns: 100 }
      );
    });

    /**
     * 高亮功能测试：不匹配时应该返回空高亮
     */
    test('不匹配时应该返回空高亮', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1, maxLength: 50 }).filter(s => !s.includes('xyz123')),
          (text) => {
            const result = highlightKeyword(text, 'xyz123');
            expect(result.highlights).toEqual([]);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
