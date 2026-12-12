/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileFunction } from 'node:vm';
import * as urls from '../website-url.mjs';

const requireAdmin = createRequire(new URL('../../server/admin/package.json', import.meta.url));
const { parse, compileScript } = requireAdmin('@vue/compiler-sfc');
const { reactive } = requireAdmin('vue');
const ts = requireAdmin('typescript');

/** 使用后台自带的 Vue 和 TS 编译器执行实际组件脚本，拦截组件发出的输入事件。 */
function loadNotice() {
  const filename = fileURLToPath(new URL('../../server/admin/src/views/uied/website/UrlSeparatorNotice.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const script = compileScript(descriptor, { id: 'website-url' });
  const js = ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const compiled = {};
  const local = createRequire(filename);
  /** 仅为同步的组件测试将纯 ESM 模块绑定到同一份已加载实现。 */
  function resolveModule(id) {
    if (local.resolve(id) === fileURLToPath(new URL('../website-url.mjs', import.meta.url))) return urls;
    return local(id);
  }
  compileFunction(js.outputText, ['exports', 'require'], { filename })(compiled, resolveModule);
  return compiled.default;
}

test('后台预览只改选中的输入，忽略失效或禁用状态的按钮', () => {
  const component = loadNotice();
  const bad = 'https://example.test/?source=ad&amp;pro_t=max#charts';
  const good = 'https://example.test/?source=ad&pro_t=max#charts';
  for (const batch of [false, true]) {
    const prefix = batch ? bad + '\r\n\t' : '';
    const props = reactive({ modelValue: prefix + bad, batch, disabled: false });
    const events = [];
    const vm = component.setup(props, { expose() {}, emit: (...args) => events.push(args) });
    assert.equal(vm.warnings.value.length, batch ? 2 : 1);
    const target = vm.warnings.value.at(-1);
    assert.equal(events.length, 0);
    props.disabled = true;
    vm.accept(target);
    props.disabled = false;
    props.modelValue = prefix + good;
    vm.accept(target);
    assert.equal(events.length, 0);
    props.modelValue = prefix + bad;
    vm.accept(target);
    assert.deepEqual(events, [['update:modelValue', prefix + good]]);
    assert.equal(props.modelValue, prefix + bad);
  }
});
