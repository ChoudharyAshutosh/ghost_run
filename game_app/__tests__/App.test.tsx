import fs from 'fs';
import path from 'path';
import React from 'react';
import { AppState, Vibration } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import {
  getBuiltInSource,
  savedGameSource,
  UPDATE_SAVED,
  USE_BUILT_IN,
} from '../src/offlineGame';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));

async function open() {
  let onChange: (state: string) => void = () => {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _: string,
    listener: typeof onChange,
  ) => {
    onChange = listener;
    return { remove: jest.fn() };
  }) as never);
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  const webView = () => tree.root.findByType('WebView' as never);
  return {
    source: () => webView().props.source,
    send: (type: string, extra?: object) =>
      act(async () =>
        webView().props.onMessage({
          nativeEvent: { data: JSON.stringify({ type, ...extra }) },
        }),
      ),
    reopen: () => act(async () => onChange('active')),
  };
}

test('opens the saved game, or the built-in one if none is saved', async () => {
  const app = await open();
  expect(app.source()).toBe(savedGameSource);
  await app.send(USE_BUILT_IN);
  expect(app.source()).toBe(getBuiltInSource());
});

test('shows an update on return, but never during a run', async () => {
  const app = await open();
  await app.send(USE_BUILT_IN);
  await app.send('runStart');
  await app.send(UPDATE_SAVED);
  await app.reopen();
  expect(app.source()).toBe(getBuiltInSource());

  await app.send('gameOver');
  expect(app.source()).toBe(getBuiltInSource());
  await app.reopen();
  expect(app.source()).toBe(savedGameSource);
});

test('vibrates longer for a heavy hit than a light one', async () => {
  const vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  const app = await open();
  await app.send('haptic', { kind: 'light' });
  await app.send('haptic', { kind: 'heavy' });
  expect(vibrate.mock.calls).toEqual([[40], [150]]);
});

test('the built-in game is a complete page', () => {
  const { html } = getBuiltInSource();
  expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
  expect(html.trimEnd().endsWith('</html>')).toBe(true);
  expect(html.length).toBeGreaterThan(
    fs.statSync(path.join(__dirname, '../../index.html')).size / 2,
  );
});
