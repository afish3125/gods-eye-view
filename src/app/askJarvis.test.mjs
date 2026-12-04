import test from 'node:test';
import assert from 'node:assert/strict';
import { askAboutViewText, askJarvisUrl, viewFromHash } from './askJarvis.js';

test('the question names the centre, the height and what the layers show', () => {
  const text = askAboutViewText(
    { center: { lat: 47.56, lon: 7.59 }, heightM: 120_400 },
    [
      { layerName: 'Live Flights', count: 5834 },
      { layerName: 'Satellites', count: 0 },
      { layerName: 'Military Flights', count: 99 },
      { layerName: 'Cameras', count: null },
    ],
  );
  assert.match(text, /centred on 47\.56°N, 7\.59°E from about 120 km up/);
  assert.match(text, /showing 5,834 Live Flights, 99 Military Flights\./);
  assert.doesNotMatch(text, /Satellites|Cameras/);
});

test('southern / western centres, low height, nothing in view, no view', () => {
  const text = askAboutViewText({
    center: { lat: -33.9, lon: -70.6 },
    heightM: 800,
  });
  assert.match(text, /33\.90°S, 70\.60°W from about 800 m up\. What is there/);
  assert.doesNotMatch(text, /showing/);
  assert.equal(askAboutViewText(null), null);
  assert.equal(askAboutViewText({ center: { lat: NaN, lon: 1 } }), null);
});

test('the address puts the text in ?ask= on the origin root', () => {
  assert.equal(
    askJarvisUrl('a b?c', 'https://h.example'),
    'https://h.example/?ask=a%20b%3Fc',
  );
});

test('the view comes from the address bar hash', () => {
  assert.deepEqual(
    viewFromHash('#v=2&lat=51.1000&lon=10.4000&alt=23000000&heading=360'),
    {
      center: { lat: 51.1, lon: 10.4 },
      heightM: 23_000_000,
    },
  );
  assert.equal(viewFromHash('#v=2'), null);
  assert.equal(viewFromHash(''), null);
});
