const { withAndroidManifest, withGradleProperties } = require('expo/config-plugins');

const REQUIRED_ANDROID_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.CHANGE_NETWORK_STATE',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.BLUETOOTH_CONNECT',
  'android.permission.WAKE_LOCK',
  'android.permission.CAMERA',
  'android.permission.POST_NOTIFICATIONS',
];

function ensureUsesPermission(manifest, name) {
  if (!manifest['uses-permission']) {
    manifest['uses-permission'] = [];
  }
  const exists = manifest['uses-permission'].some(
    (entry) => entry.$ && entry.$['android:name'] === name
  );
  if (!exists) {
    manifest['uses-permission'].push({
      $: { 'android:name': name },
    });
  }
}

function ensureUsesFeature(manifest, name, required = 'false') {
  if (!manifest['uses-feature']) {
    manifest['uses-feature'] = [];
  }
  const exists = manifest['uses-feature'].some(
    (entry) => entry.$ && entry.$['android:name'] === name
  );
  if (!exists) {
    manifest['uses-feature'].push({
      $: {
        'android:name': name,
        'android:required': required,
      },
    });
  }
}

/**
 * Local Expo SDK 58-compatible config plugin for react-native-webrtc.
 * Replaces outdated @config-plugins/react-native-webrtc (which pinned peer expo@^53)
 * and sets AndroidManifest permissions, features, and minSdkVersion >= 24.
 */
module.exports = function withPulseChatWebRTC(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    for (const permission of REQUIRED_ANDROID_PERMISSIONS) {
      ensureUsesPermission(manifest, permission);
    }

    ensureUsesFeature(manifest, 'android.hardware.microphone', 'false');
    ensureUsesFeature(manifest, 'android.hardware.audio.output', 'false');
    ensureUsesFeature(manifest, 'android.hardware.camera', 'false');

    const application = manifest.application && manifest.application[0];
    if (application && application.$) {
      // Allows testing against local HTTP LAN servers as well as public HTTPS servers
      application.$['android:usesCleartextTraffic'] = 'true';
    }

    return cfg;
  });

  config = withGradleProperties(config, (cfg) => {
    const props = cfg.modResults;
    const setProp = (key, value) => {
      const idx = props.findIndex((p) => p.type === 'property' && p.key === key);
      if (idx >= 0) {
        props[idx].value = String(value);
      } else {
        props.push({ type: 'property', key, value: String(value) });
      }
    };

    // react-native-webrtc M124 requires Android minSdkVersion >= 24
    setProp('android.minSdkVersion', '24');
    return cfg;
  });

  return config;
};
