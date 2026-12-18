import test from 'node:test';
import assert from 'node:assert/strict';

import { getStudyResource } from './learningResources.js';

test('creates exact skill-specific labels and reliable mapped URLs', () => {
  const resource = getStudyResource('React', []);

  assert.equal(resource.title, 'Study React Step-by-Step');
  assert.equal(resource.url, 'https://react.dev/learn');
  assert.equal(resource.readingUrl, 'https://react.dev/learn');
  assert.equal(resource.topics.length, 3);
  assert.match(resource.practice, /searchable task dashboard/i);
  assert.match(resource.videoUrl, /youtube\.com\/results/);
  assert.match(resource.videoUrl, /React.*full\+course\+tutorial\+in\+english\+tamil/i);
});

test('uses backend URLs and descriptions when valid', () => {
  const resource = getStudyResource('SQL', [{
    title: 'Backend SQL Course',
    url: 'https://sqlbolt.com/',
    description: 'Learn joins and queries through practice.',
  }]);

  assert.equal(resource.title, 'Study SQL Step-by-Step');
  assert.equal(resource.url, 'https://sqlbolt.com/');
  assert.equal(resource.description, 'Learn joins and queries through practice.');
});

test('falls back to roadmap.sh and a clear subtitle for unknown skills', () => {
  const resource = getStudyResource('Quantum Computing', []);

  assert.equal(resource.title, 'Study Quantum Computing Step-by-Step');
  assert.equal(resource.url, 'https://roadmap.sh/');
  assert.match(resource.description, /concepts, hands-on examples, and guided practice/i);
  assert.equal(resource.topics.length, 3);
  assert.match(resource.videoUrl, /Quantum\+Computing\+full\+course\+tutorial\+in\+english\+tamil/i);
});

test('rejects unsafe backend URLs and uses the safe fallback', () => {
  const resource = getStudyResource('Python', [{
    url: 'javascript:alert(1)',
  }]);

  assert.equal(resource.url, 'https://docs.python.org/3/tutorial/');
});
