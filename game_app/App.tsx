import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  StatusBar,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  getBuiltInSource,
  savedGameSource,
  syncScript,
  UPDATE_SAVED,
  USE_BUILT_IN,
} from './src/offlineGame';

function App() {
  const isDarkMode = useColorScheme() === 'dark';

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const webView = useRef<WebView>(null);
  const isPlaying = useRef(false);
  const hasUpdate = useRef(false);
  const [game, setGame] = useState({ builtIn: false, loadCount: 0 });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        return;
      }
      // A new version shows on the next launch, or here when the player
      // returns to the app and is not in the middle of a run.
      if (hasUpdate.current && !isPlaying.current) {
        hasUpdate.current = false;
        setGame(({ loadCount }) => ({
          builtIn: false,
          loadCount: loadCount + 1,
        }));
      } else {
        webView.current?.injectJavaScript(
          'window.__syncGame && window.__syncGame(); true;',
        );
      }
    });
    return () => subscription.remove();
  }, []);

  const onMessage = (event: WebViewMessageEvent) => {
    let type: unknown;
    try {
      type = JSON.parse(event.nativeEvent.data).type;
    } catch {
      return;
    }
    switch (type) {
      case USE_BUILT_IN:
        setGame(({ loadCount }) => ({
          builtIn: true,
          loadCount: loadCount + 1,
        }));
        break;
      case UPDATE_SAVED:
        hasUpdate.current = true;
        break;
      case 'storyStart':
      case 'runStart':
        isPlaying.current = true;
        break;
      case 'ready':
      case 'gameOver':
        isPlaying.current = false;
        break;
    }
  };

  return (
    <View style={styles.container}>
      <WebView
        key={game.loadCount}
        ref={webView}
        source={game.builtIn ? getBuiltInSource() : savedGameSource}
        style={styles.game}
        injectedJavaScript={syncScript}
        onMessage={onMessage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#06070f',
  },
  game: {
    flex: 1,
    backgroundColor: '#06070f',
  },
});

export default App;
