/**
 * @file useCache.test.ts
 * @description 前端用户界面组件
 * @author Tomda
 * @copyright 版权所有 (c) 2026 UIED技术团队
 * @website https://fsuied.com
 * @license MIT
 * @version 1.0.0
 */

import * as fc from 'fast-check';
import { act, renderHook } from '@testing-library/react';
import { clearPendingRequests, executeDeduplicatedRequest, getPendingRequestCount, getPendingRequestKeys } from './useDeduplicatedRequest';
import { clearAllCache, getCacheStats, clearCacheByPattern, useCache } from './useCache';

const key = fc.stringMatching(/^[a-z]{1,10}$/);
const options = { numRuns: 80, seed: 20261212, includeErrorInReport: true };

afterEach(() => {
  clearPendingRequests();
  clearAllCache();
});

test('同键并发只执行一次，无论成功失败都释放，后续重新拉取', async () => {
  await fc.assert(fc.asyncProperty(key, fc.integer({ min: 2, max: 12 }), fc.boolean(), async (name, n, fail) => {
    clearPendingRequests();
    const fetcher = jest.fn(async () => {
      if (fail) throw new Error('临时错误');
      return name;
    });
    const pending = Array.from({ length: n }, () => executeDeduplicatedRequest(name, fetcher));
    expect(getPendingRequestKeys()).toEqual([name]);
    const rows = await Promise.allSettled(pending);
    expect(fetcher).toHaveBeenCalledTimes(1);
    rows.forEach((row, index) => {
      expect(row.status).toBe(fail ? 'rejected' : 'fulfilled');
      if (row.status === 'fulfilled') expect(row.value).toEqual({ data: name, isReused: index > 0 });
    });
    expect(getPendingRequestCount()).toBe(0);
    expect(await executeDeduplicatedRequest(name, async () => 42)).toEqual({ data: 42, isReused: false });
  }), options);
});

test('不同键互不阻塞，清空后旧请求完成不能移除同键的新请求', async () => {
  await fc.assert(fc.asyncProperty(key, async name => {
    let finish!: () => void;
    const first = executeDeduplicatedRequest(name, async () => 1);
    const other = executeDeduplicatedRequest(name + 'x', async () => 2);
    expect(getPendingRequestCount()).toBe(2);
    clearPendingRequests();
    expect(getPendingRequestKeys()).toEqual([]);
    const next = executeDeduplicatedRequest(name, () => new Promise<void>(resolve => { finish = resolve; }));
    try {
      expect((await first).data).toBe(1);
      expect((await other).data).toBe(2);
      expect(getPendingRequestKeys()).toEqual([name]);
    } finally {
      finish();
      await next;
    }
    expect(getPendingRequestCount()).toBe(0);
  }), options);
});

test('实际 Hook 写入后按模式清除，只影响匹配的键且不改变调用方正则状态', async () => {
  await fc.assert(fc.asyncProperty(key, fc.boolean(), async (prefix, global) => {
    clearAllCache();
    const fetcher = async () => prefix;
    const keys = [prefix + '1', prefix + '2', '0' + prefix];
    for (const name of keys) {
      const hook = renderHook(() => useCache({ key: name, fetcher }));
      await act(async () => {});
      expect(hook.result.current.data).toBe(prefix);
      hook.unmount();
    }
    expect(getCacheStats()).toEqual({ size: 3, keys });
    const pattern = new RegExp('^' + prefix, global ? 'g' : '');
    clearCacheByPattern(pattern);
    expect(pattern.lastIndex).toBe(0);
    expect(getCacheStats().keys).toEqual([keys[2]]);
    clearAllCache();
    expect(getCacheStats()).toEqual({ size: 0, keys: [] });
  }), { ...options, numRuns: 30 });
});
