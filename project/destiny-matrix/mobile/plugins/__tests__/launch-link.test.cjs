const test = require('node:test');
const assert = require('node:assert/strict');
const { patchMainActivity } = require('../withLaunchLink');

const template = `package com.arcanasense.app
import expo.modules.splashscreen.SplashScreenManager

import android.os.Build

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}`;

test('a link delivered to a relaunched activity becomes its intent before React reads it, once per prebuild', () => {
  const updated = patchMainActivity(template, 'kt');
  assert.equal(patchMainActivity(updated, 'kt'), updated);
  assert.match(updated, /override fun onNewIntent\(intent: Intent\) \{\n {4}setIntent\(intent\)\n {4}super\.onNewIntent\(intent\)/);
  assert.equal(updated.split('import android.content.Intent').length, 2);
  assert.ok(updated.indexOf('setIntent(intent)') < updated.indexOf('super.onNewIntent(intent)'));
});

test('a template that already handles new intents or is not Kotlin fails the build instead of losing the handler', () => {
  assert.throws(() => patchMainActivity(template.replace('  override fun onCreate', '  override fun onNewIntent(intent: Intent) {}\n  override fun onCreate'), 'kt'), /already handles onNewIntent/);
  assert.throws(() => patchMainActivity('class Other {}', 'kt'), /Cannot safely locate/);
  assert.throws(() => patchMainActivity(template, 'java'), /Kotlin/);
});
