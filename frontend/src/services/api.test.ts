/**
 * @file api.test.ts
 * @description 前端用户界面组件
 * @author Tomda
 * @copyright 版权所有 (c) 2026 UIED技术团队
 * @website https://fsuied.com
 * @license MIT
 * @version 1.0.0
 */

import * as fc from 'fast-check';
import type { AxiosError } from 'axios';
import api, { RETRY_CONFIG, getRetryDelay, recordWebsiteClick, shouldRetryRequest, withoutRequestRetry, type ExtendedAxiosRequestConfig } from './api';

test('69a626ef 点击上报在首个成功渠道停止，未入队才走 keepalive 和普通请求', async () => {
  const beaconDescriptor = Object.getOwnPropertyDescriptor(navigator, 'sendBeacon');
  const fetchDescriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
  const post = jest.spyOn(api, 'post').mockResolvedValue({});
  try {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 99999 }), fc.boolean(), fc.boolean(),
      async (id, sent, ok) => {
        const beacon = jest.fn().mockReturnValue(sent);
        const send = jest.fn().mockResolvedValue({ ok });
        Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon });
        Object.defineProperty(window, 'fetch', { configurable: true, value: send });
        post.mockClear();
        const path = '/websites/' + id + '/click';
        await recordWebsiteClick('   ');
        await recordWebsiteClick(' ' + id + ' ');
        expect(beacon).toHaveBeenCalledTimes(1);
        expect(beacon).toHaveBeenCalledWith('/api' + path, expect.any(Blob));
        expect(send).toHaveBeenCalledTimes(Number(!sent));
        if (!sent) expect(send).toHaveBeenCalledWith('/api' + path, expect.objectContaining({ method: 'POST', keepalive: true }));
        expect(post).toHaveBeenCalledTimes(Number(!sent && !ok));
        if (!sent && !ok) expect(post).toHaveBeenCalledWith(path);
      }), { seed: 20261212, numRuns: 100 });
  } finally {
    post.mockRestore();
    if (beaconDescriptor) Object.defineProperty(navigator, 'sendBeacon', beaconDescriptor);
    else Reflect.deleteProperty(navigator, 'sendBeacon');
    if (fetchDescriptor) Object.defineProperty(window, 'fetch', fetchDescriptor);
    else Reflect.deleteProperty(window, 'fetch');
  }
});

describe('5077a39d 真实重试决策', () => {
  test('穷举请求方法、临时错误、取消、重试次数和禁用标记', () => {
    for (const method of ['GET', 'head', 'options', 'post', 'put', 'patch', 'delete']) {
      for (const status of [0, 200, 400, 403, 404, 408, 429, 500, 502, 503, 504]) {
        for (const count of [0, 1, 2, 3]) {
          for (const disabled of [false, true]) {
            for (const canceled of [false, true]) {
              const error = { code: canceled ? 'ERR_CANCELED' : 'ECONNABORTED',
                response: status ? { status } : undefined } as AxiosError;
              const config = { method, _retryCount: count };
              const request = disabled ? withoutRequestRetry(config) : config;
              const allowed = !disabled && !canceled && count < 2 && ['GET', 'head', 'options'].includes(method)
                && [0, 408, 502, 503, 504].includes(status);
              expect(shouldRetryRequest(error, request as ExtendedAxiosRequestConfig)).toBe(allowed);
            }
          }
        }
      }
    }
  });

  test('生成式验证未列出状态不触发重试，重试延迟倍增且上限为两次', () => {
    expect(RETRY_CONFIG.maxRetries).toBe(2);
    expect(getRetryDelay(0)).toBe(1000);
    fc.assert(fc.property(fc.integer({ min: 100, max: 599 }), fc.integer({ min: 0, max: 10 }), (status, n) => {
      const error = { response: { status } } as AxiosError;
      expect(shouldRetryRequest(error, { method: 'get' } as ExtendedAxiosRequestConfig))
        .toBe([408, 502, 503, 504].includes(status));
      expect(getRetryDelay(n + 1)).toBe(2 * getRetryDelay(n));
    }), { seed: 20261212, numRuns: 300 });
  });

  test('真实请求拦截器去重 API 前缀，兼容旧设置路径并保留嵌套查询', async () => {
    await fc.assert(fc.asyncProperty(fc.constantFrom('/api/uied/setting/public', '/uied/setting/public', '/api/settings/public'),
      fc.nat(), async (path, value) => {
        const suffix = '?return=/article?item=' + value;
        const response = await api.get(path + suffix, {
          baseURL: '/api',
          adapter: async config => ({ data: config.url, config, headers: {}, status: 200, statusText: 'OK' }),
        });
        expect(response.data).toBe('/settings/public' + suffix);
      }), { seed: 20261212, numRuns: 100 });
  });
});
