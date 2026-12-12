/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

import * as fc from 'fast-check';
import { act, render } from '@testing-library/react';
import SearchPage from './index';
import search from '../../services/searchService';

let mockQuery = '';
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  Link: 'a',
  useLocation: () => ({ pathname: '/search', search: mockQuery }),
  useNavigate: () => mockNavigate,
}), { virtual: true });
jest.mock('../../hooks/useFrontendConfig', () => ({ useFrontendConfig: () => ({ config: {} }) }));
jest.mock('../../hooks/usePermalinkConfig', () => ({ usePermalinkConfig: () => ({ config: {} }) }));
jest.mock('../../services/api', () => ({ get: async () => ({ data: { total: 1 } }) }));
jest.mock('../../services/searchService', () => ({
  aiSearch: jest.fn(),
  globalSearch: jest.fn(),
  getHotSearches: async () => [],
  getSuggestions: async () => [],
}));
jest.mock('../../components/HeroBanner', () => () => null);
jest.mock('../../components/AdBanner', () => () => null);
jest.mock('../../components/ToolCard', () => () => null);
jest.mock('../../components/AISearchSidebar', () => () => null);

test('ed66354a 普通搜索初次和缓存命中均不调用模型，显式 AI 搜索才调用', async () => {
  (search.globalSearch as jest.Mock).mockResolvedValue({ lists: [{ id: 1, name: '工具', url: 'https://example.test' }] });
  (search.aiSearch as jest.Mock).mockResolvedValue({ results: [], expandedKeywords: [] });
  await fc.assert(fc.asyncProperty(fc.stringMatching(/^[a-z]{1,9}$/), fc.constantFrom('', '&ai=0', '&ai=true'),
    async (word, suffix) => {
      jest.clearAllMocks();
      mockQuery = '?q=' + word + suffix;
      const page = render(<SearchPage />);
      /** 改变实际页面读取的路由参数并等待异步检索完成。 */
      async function visit(query: string) {
        mockQuery = query;
        await act(async () => { page.rerender(<SearchPage />); });
      }
      try {
        await visit(mockQuery);
        await visit('?q=' + word + 'x');
        await visit('?q=' + word);
        expect(search.globalSearch).toHaveBeenCalledTimes(2);
        expect(search.aiSearch).not.toHaveBeenCalled();
        await visit('?q=' + word + '&ai=1');
        expect(search.aiSearch).toHaveBeenCalledTimes(1);
      } finally {
        page.unmount();
      }
    }), { numRuns: 24, seed: 20261212, includeErrorInReport: true });
});
