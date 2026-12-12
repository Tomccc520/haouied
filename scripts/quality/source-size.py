# @copyright Tomda (https://www.tomda.top)
# @copyright UIED技术团队 (https://fsuied.com)
# @author UIED技术团队
# @createDate 2026-12-12

"""从 Git 对象和实际工作树分别统计文件数、字节和源码物理行数。"""
import json
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = '911d0cec05a9854057b6d7061e3e21c720da7145'
EXT = {'.ts', '.js', '.vue', '.tsx', '.jsx', '.scss', '.less', '.css', '.mjs', '.cjs'}


def git(*args, data=None):
    """按原始字节读取版本内容，中文和空格文件名不做转义。"""
    return subprocess.check_output(['git', *args], cwd=ROOT, input=data)


def baseline():
    """一次批量读取固定提交的文件，避免检出覆盖本地修改。"""
    files = []
    for record in git('ls-tree', '-rz', BASE).split(b'\0')[:-1]:
        meta, path = record.split(b'\t', 1)
        _, kind, oid = meta.split()
        if kind == b'blob':
            files.append((path.decode(), oid))
    blobs = git('cat-file', '--batch', data=b''.join(oid + b'\n' for _, oid in files))
    pos = 0
    for name, oid in files:
        end = blobs.index(b'\n', pos)
        actual, _, size = blobs[pos:end].split()
        assert actual == oid
        pos = end + 1
        yield name, blobs[pos:pos + int(size)]
        pos += int(size) + 1


def working_tree():
    """包含未忽略的新文件，排除已经删除的索引路径。"""
    names = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').decode().split('\0')
    for name in set(names) - {''}:
        path = ROOT / name
        if path.is_symlink():
            yield name, str(path.readlink()).encode()
        elif path.is_file():
            yield name, path.read_bytes()


def classify(name):
    """业务实现、测试、交付工具、迁移文件与历史资产分列统计。"""
    ext = Path(name).suffix
    if name.startswith('server/frontend/'):
        return 'admin_dist'
    if name.startswith('server/scripts/') and ext == '.json':
        return 'migration_data'
    if name.startswith('server/modules/'):
        return 'modules'
    if ext == '.backup':
        return 'backup'
    if ext == '.sql':
        return 'sql'
    if '.test.' in name or name.startswith(('server/server/test/', 'scripts/quality/')):
        return 'tests_quality'
    if ext in EXT and name.startswith(('frontend/src/', 'server/admin/src/', 'server/server/app/')):
        return 'app'
    if ext in EXT | {'.sh', '.py'}:
        return 'other_code'
    return 'other'


def measure(files):
    """物理行按 LF 计，末行没有换行也计一行，包含空行和注释。"""
    result = defaultdict(Counter)
    for name, content in files:
        category = classify(name)
        for key in ('all', category):
            result[key].update(files=1, bytes=len(content))
        if category in {'app', 'backup', 'other_code', 'tests_quality', 'sql'}:
            result[category]['lines'] += content.count(b'\n') + int(bool(content) and not content.endswith(b'\n'))
    return result


if __name__ == '__main__':
    print(json.dumps({BASE: measure(baseline()), 'working_tree': measure(working_tree())},
                     sort_keys=True, indent=2))
