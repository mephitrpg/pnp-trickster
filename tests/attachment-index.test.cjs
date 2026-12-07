const assert = require('node:assert/strict');
const test = require('node:test');
const { importTypeScript } = require('./load-typescript.cjs');

test('attachment gallery indexes children by parent and retains unresolved assets', async () => {
  const { attachmentIndex } = await importTypeScript('../src/tricks/ModPreview/attachment-index.ts');
  const entry = (id, guid, extra = {}) => ({ id, guids: [guid], name: id, url: id, role: 'image', customObjectKind: 'token', scale: [1, 1, 1], count: 1, ...extra });
  const first = entry('first', 'p1', { hasAttachments: true, sourceKey: 'ImageURL' });
  const second = entry('second', 'p2', { hasAttachments: true, sourceKey: 'ImageURL' });
  const child = entry('child1', 'same', { attachedTo: { guid: 'p1', name: 'first' }, hasAttachments: true });
  const other = entry('child2', 'same', { attachedTo: { guid: 'p2', name: 'second' } });
  const grandchild = entry('grandchild', 'nested', { attachedTo: { guid: 'same', name: 'child1' } });
  const missing = entry('missing', 'orphan', { attachedTo: { guid: 'absent', name: 'absent' } });
  const index = attachmentIndex([first, second, child, other, grandchild, missing]);
  assert.deepEqual(index.roots.map(item => item.id), ['first', 'second', 'missing']);
  assert.deepEqual(index.descendants(first).map(item => item.id), ['child1', 'grandchild']);
  assert.deepEqual(index.descendants(second).map(item => item.id), ['child2']);
  assert.equal(index.rootOf(child).id, 'first');
  assert.equal(index.rootOf(other).id, 'second');
});
