import { Buffer } from 'buffer';
global.Buffer = Buffer;

import { LogBox, Platform } from 'react-native';

LogBox.ignoreLogs([
  'props.pointerEvents is deprecated. Use style.pointerEvents',
]);

if (Platform.OS === 'web') {
  const originalWarn = console.warn;
  console.warn = (...args) => {
    if (typeof args[0] === 'string' && args[0].includes('props.pointerEvents is deprecated')) {
      return;
    }
    originalWarn(...args);
  };

  // Suppress expo-font / fontfaceobserver 12s timeout rejections on slow web loads;
  // injected @font-face rules still apply once the font finishes downloading.
  try {
    const ExpoFontLoader = require('expo-font/build/ExpoFontLoader').default;
    if (ExpoFontLoader && typeof ExpoFontLoader.loadAsync === 'function') {
      const originalLoadAsync = ExpoFontLoader.loadAsync.bind(ExpoFontLoader);
      ExpoFontLoader.loadAsync = (fontFamilyName, resource) =>
        Promise.resolve(originalLoadAsync(fontFamilyName, resource)).catch((err) => {
          if (typeof err?.message === 'string' && err.message.includes('timeout exceeded')) {
            return undefined;
          }
          throw err;
        });
    }
  } catch {
    // Unhandledrejection fallback below catches fontfaceobserver timeouts if module path differs.
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event?.reason;
      const msg = reason?.message;
      if (
        typeof msg === 'string' &&
        msg.includes('timeout exceeded') &&
        String(reason?.stack || '').includes('fontfaceobserver')
      ) {
        event.preventDefault();
      }
    });
  }
}

import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
