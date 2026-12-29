import test from 'node:test';
import assert from 'node:assert/strict';
import { questionImageAlt, isSupportedQuestionImage, removeMediaItem, moveMediaItem } from '../core/cbt-media.js';

test('CBT image alt text removes filename extension and normalizes separators', () => {
  assert.equal(questionImageAlt('cell_diagram-final.PNG'), 'cell diagram final');
  assert.equal(questionImageAlt('forces-and-motion.jpg'), 'forces and motion');
  assert.equal(questionImageAlt('   '), 'Question image');
});

test('CBT question images accept only JPEG and PNG MIME types', () => {
  assert.equal(isSupportedQuestionImage('image/jpeg'), true);
  assert.equal(isSupportedQuestionImage('image/png'), true);
  assert.equal(isSupportedQuestionImage('image/svg+xml'), false);
  assert.equal(isSupportedQuestionImage('image/gif'), false);
  assert.equal(isSupportedQuestionImage('application/pdf'), false);
});

test('CBT media removal preserves remaining order without mutating input', () => {
  const original = ['stem-a', 'stem-b', 'stem-c'];
  assert.deepEqual(removeMediaItem(original, 1), ['stem-a', 'stem-c']);
  assert.deepEqual(original, ['stem-a', 'stem-b', 'stem-c']);
  assert.deepEqual(removeMediaItem(original, 99), original);
});

test('CBT media reordering is stable and does not mutate input', () => {
  const original = ['first', 'second', 'third'];
  assert.deepEqual(moveMediaItem(original, 2, 0), ['third', 'first', 'second']);
  assert.deepEqual(moveMediaItem(original, 0, 1), ['second', 'first', 'third']);
  assert.deepEqual(moveMediaItem(original, 0, 99), original);
  assert.deepEqual(original, ['first', 'second', 'third']);
});
