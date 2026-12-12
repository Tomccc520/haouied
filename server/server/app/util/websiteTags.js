/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

'use strict';

const aliases = new Map();
for (const [ key, names ] of Object.entries({
  official: [ '官网', '官方' ],
  recommended: [ '推荐', 'recommend' ],
  enterprise_verified: [ '企业认证', 'enterpriseverified', 'enterprise', 'verified_enterprise' ],
})) {
  for (const alias of [ key, 'weight:' + key, ...names ]) aliases.set(alias, key);
}

/** 权重只接受列出的中英文别名，普通标签允许与对象原型属性同名。 */
function normalizeWebsiteWeightTag(value) {
  return aliases.get(String(value || '').trim().toLowerCase()) || '';
}

/** 搜索兼容中文逗号和历史纯文本标量，其他入口只把非 JSON 文本按英文逗号拆分。 */
function tagRows(source, search) {
  if (Array.isArray(source)) return source;
  if (search) source = String(source || '').trim();
  if (!source || typeof source !== 'string') return [];
  try {
    const parsed = JSON.parse(source);
    if (Array.isArray(parsed)) return parsed;
    if (!search) return [];
  } catch (_) {
    // 旧版数据库允许存储逗号分隔的标签。
  }
  return source.split(search ? /[，,]/ : ',');
}

/** 按首次出现的顺序分别去重普通标签与运营权重，不修改输入数组。 */
function parseWebsiteTagBundle(source, search = false) {
  const tags = new Set();
  const weightTags = new Set();
  for (const value of tagRows(source, search)) {
    const item = String(value || '').trim();
    if (!item) continue;
    const weight = normalizeWebsiteWeightTag(item.replace(/^weight:/i, ''));
    if (weight) weightTags.add(weight);
    else tags.add(item);
  }
  return { tags: [ ...tags ], weightTags: [ ...weightTags ] };
}

module.exports = { normalizeWebsiteWeightTag, parseWebsiteTagBundle };
