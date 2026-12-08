const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
  withMainApplication,
} = require('expo/config-plugins');

const PAHO_DEPENDENCY =
  'implementation("org.eclipse.paho:org.eclipse.paho.client.mqttv3:1.2.5")';
const MQTT_PACKAGE_IMPORT =
  'import com.smartpower.stripmobile.mqtt.MqttTcpPackage';

const NETWORK_SECURITY_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="true">192.168.4.1</domain>
    <domain includeSubdomains="true">localhost</domain>
    <domain includeSubdomains="true">10.0.2.2</domain>
  </domain-config>
</network-security-config>
`;

const PROGUARD_SNIPPET = `
# Eclipse Paho MQTT v3 TCP/SSL client & ElectroNova native MQTT module
-keep class org.eclipse.paho.client.mqttv3.** { *; }
-dontwarn org.eclipse.paho.client.mqttv3.**
-keep class com.smartpower.stripmobile.mqtt.** { *; }
`;

function withNativeMqttTcp(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const ensurePermission = (permName) => {
      const exists = manifest['uses-permission'].some(
        (p) => p.$ && p.$['android:name'] === permName
      );
      if (!exists) {
        manifest['uses-permission'].push({
          $: { 'android:name': permName },
        });
      }
    };
    ensurePermission('android.permission.INTERNET');
    ensurePermission('android.permission.ACCESS_NETWORK_STATE');
    ensurePermission('android.permission.ACCESS_WIFI_STATE');
    ensurePermission('android.permission.CHANGE_WIFI_STATE');
    ensurePermission('android.permission.CHANGE_NETWORK_STATE');
    ensurePermission('android.permission.ACCESS_COARSE_LOCATION');
    ensurePermission('android.permission.ACCESS_FINE_LOCATION');

    const mainApp = manifest.application?.[0];
    if (mainApp && mainApp.$) {
      mainApp.$['android:usesCleartextTraffic'] = 'true';
      mainApp.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    }
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    // 1. Preserve short CMake staging path on Windows to avoid 260-char ninja path failures
    if (
      process.platform === 'win32' &&
      !contents.includes('buildStagingDirectory')
    ) {
      contents = contents.replace(
        /namespace\s+['"]com\.smartpower\.stripmobile['"]/,
        `externalNativeBuild { cmake { buildStagingDirectory file('C:/c') } }\n    namespace 'com.smartpower.stripmobile'`
      );
    }

    // 2. Wire optional production release keystore properties (falls back cleanly to debug keystore if unset)
    if (!contents.includes('MYAPP_UPLOAD_STORE_FILE')) {
      contents = contents.replace(
        /signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\}\s*\}/,
        (match) => {
          const inner = match.replace(/\}\s*$/, '');
          return `${inner}
        release {
            if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {
                storeFile file(MYAPP_UPLOAD_STORE_FILE)
                storePassword MYAPP_UPLOAD_STORE_PASSWORD
                keyAlias MYAPP_UPLOAD_KEY_ALIAS
                keyPassword MYAPP_UPLOAD_KEY_PASSWORD
            }
        }
    }`;
        }
      );
      contents = contents.replace(
        /(release\s*\{\s*(?:\/\/[^\n]*\n\s*)*)signingConfig\s+signingConfigs\.debug/,
        `$1signingConfig project.hasProperty('MYAPP_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`
      );
    }

    // 3. Add Eclipse Paho MQTT v3 TCP/SSL dependency
    if (!contents.includes('org.eclipse.paho.client.mqttv3')) {
      contents = contents.replace(
        /implementation\("com\.facebook\.react:react-android"\)/,
        `implementation("com.facebook.react:react-android")\n\n    // Direct Native Android MQTT v3.1.1 over TCP/SSL (smartnest.cz:1883)\n    ${PAHO_DEPENDENCY}`
      );
    }

    mod.modResults.contents = contents;
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    let src = mod.modResults.contents;
    if (!src.includes(MQTT_PACKAGE_IMPORT)) {
      src = src.replace(
        /import com\.facebook\.react\.defaults\.DefaultNewArchitectureEntryPoint/,
        `import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint\n${MQTT_PACKAGE_IMPORT}`
      );
    }
    if (!src.includes('MqttTcpPackage()')) {
      src = src.replace(
        /PackageList\(this\)\.packages\.apply\s*\{[\s\S]*?\}/,
        `PackageList(this).packages.apply {\n          add(MqttTcpPackage())\n        }`
      );
    }
    mod.modResults.contents = src;
    return mod;
  });

  config = withGradleProperties(config, (mod) => {
    const minifyItem = mod.modResults.find(
      (item) =>
        item.type === 'property' &&
        item.key === 'android.enableMinifyInReleaseBuilds'
    );
    if (minifyItem) {
      minifyItem.value = 'false';
    } else {
      mod.modResults.push({
        type: 'property',
        key: 'android.enableMinifyInReleaseBuilds',
        value: 'false',
      });
    }
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const platformRoot = mod.modRequest.platformProjectRoot;
      const templateDir = path.join(projectRoot, 'plugins', 'android-mqtt');
      const targetPkgDir = path.join(
        platformRoot,
        'app',
        'src',
        'main',
        'java',
        'com',
        'smartpower',
        'stripmobile',
        'mqtt'
      );
      fs.mkdirSync(targetPkgDir, { recursive: true });

      for (const fileName of ['MqttTcpModule.kt', 'MqttTcpPackage.kt']) {
        const srcFile = path.join(templateDir, fileName);
        const destFile = path.join(targetPkgDir, fileName);
        fs.copyFileSync(srcFile, destFile);
      }

      const proguardPath = path.join(platformRoot, 'app', 'proguard-rules.pro');
      if (fs.existsSync(proguardPath)) {
        const existingRules = fs.readFileSync(proguardPath, 'utf8');
        if (!existingRules.includes('org.eclipse.paho.client.mqttv3')) {
          fs.writeFileSync(
            proguardPath,
            `${existingRules.trimEnd()}\n${PROGUARD_SNIPPET}`,
            'utf8'
          );
        }
      }

      // 4. Enforce ElectroNova dark obsidian splash & icon background (#07101F) in colors.xml & styles.xml,
      //    plus explicit cleartext HTTP permission for ESP32 SoftAP (http://192.168.4.1)
      const resDir = path.join(platformRoot, 'app', 'src', 'main', 'res');
      const xmlDir = path.join(resDir, 'xml');
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(xmlDir, 'network_security_config.xml'),
        NETWORK_SECURITY_CONFIG_XML,
        'utf8'
      );
      const colorsXmlPath = path.join(resDir, 'values', 'colors.xml');
      if (fs.existsSync(colorsXmlPath)) {
        fs.writeFileSync(
          colorsXmlPath,
          `<resources>\n  <color name="splashscreen_background">#07101F</color>\n  <color name="iconBackground">#07101F</color>\n  <color name="colorPrimary">#2563EB</color>\n  <color name="activityBackground">#07101F</color>\n</resources>\n`,
          'utf8'
        );
      }

      const stylesXmlPath = path.join(resDir, 'values', 'styles.xml');
      if (fs.existsSync(stylesXmlPath)) {
        fs.writeFileSync(
          stylesXmlPath,
          `<resources xmlns:tools="http://schemas.android.com/tools">\n  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">\n    <item name="android:editTextBackground">@drawable/rn_edit_text_material</item>\n    <item name="colorPrimary">@color/colorPrimary</item>\n    <item name="android:statusBarColor">@android:color/transparent</item>\n    <item name="android:navigationBarColor">@android:color/transparent</item>\n    <item name="android:windowBackground">@color/activityBackground</item>\n  </style>\n  <style name="Theme.App.SplashScreen" parent="AppTheme">\n    <item name="android:windowBackground">@drawable/splashscreen_logo</item>\n    <item name="android:windowSplashScreenBackground" tools:targetApi="31">@color/splashscreen_background</item>\n    <item name="android:windowSplashScreenAnimatedIcon" tools:targetApi="31">@drawable/splashscreen_animated_icon</item>\n  </style>\n</resources>\n`,
          'utf8'
        );
      }

      // Bundle high-res splashscreen_image.png in drawable-nodpi and write 220dp splashscreen_logo.xml + 44dp inset splashscreen_animated_icon.xml
      const splashSrcPng = path.join(projectRoot, 'assets', 'splash-icon.png');
      const nodpiDir = path.join(resDir, 'drawable-nodpi');
      const drawableDir = path.join(resDir, 'drawable');
      fs.mkdirSync(nodpiDir, { recursive: true });
      fs.mkdirSync(drawableDir, { recursive: true });
      if (fs.existsSync(splashSrcPng)) {
        fs.copyFileSync(
          splashSrcPng,
          path.join(nodpiDir, 'splashscreen_image.png')
        );
      }
      for (const densityDir of [
        'drawable-mdpi',
        'drawable-hdpi',
        'drawable-xhdpi',
        'drawable-xxhdpi',
        'drawable-xxxhdpi',
      ]) {
        const legacyPng = path.join(resDir, densityDir, 'splashscreen_logo.png');
        if (fs.existsSync(legacyPng)) {
          fs.unlinkSync(legacyPng);
        }
      }
      const splashLayerXml = `<?xml version="1.0" encoding="utf-8"?>\n<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n  <item android:drawable="@color/splashscreen_background"/>\n  <item\n    android:width="220dp"\n    android:height="220dp"\n    android:gravity="center">\n    <bitmap\n      android:src="@drawable/splashscreen_image"\n      android:gravity="fill"/>\n  </item>\n</layer-list>\n`;
      fs.writeFileSync(
        path.join(drawableDir, 'splashscreen_logo.xml'),
        splashLayerXml,
        'utf8'
      );
      fs.writeFileSync(
        path.join(drawableDir, 'ic_launcher_background.xml'),
        splashLayerXml,
        'utf8'
      );
      fs.writeFileSync(
        path.join(drawableDir, 'splashscreen_animated_icon.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<inset xmlns:android="http://schemas.android.com/apk/res/android"\n  android:drawable="@drawable/splashscreen_image"\n  android:inset="44dp"/>\n`,
        'utf8'
      );

      for (const xmlName of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
        const xmlPath = path.join(resDir, 'mipmap-anydpi-v26', xmlName);
        if (fs.existsSync(xmlPath)) {
          const cleaned = fs
            .readFileSync(xmlPath, 'utf8')
            .replace(/\s*<monochrome[^>]*\/>/g, '');
          fs.writeFileSync(xmlPath, cleaned, 'utf8');
        }
      }

      // 5. Bundle IBM Plex Sans Arabic TTFs natively into android/app/src/main/assets/fonts/
      //    so ReactFontManager loads them synchronously on Frame 0 without Fabric TextLayoutManager cache clipping.
      const assetsFontsDir = path.join(
        platformRoot,
        'app',
        'src',
        'main',
        'assets',
        'fonts'
      );
      fs.mkdirSync(assetsFontsDir, { recursive: true });
      const fontPkgDir = path.join(
        projectRoot,
        'node_modules',
        '@expo-google-fonts',
        'ibm-plex-sans-arabic'
      );
      const fontEntries = [
        ['400Regular', 'IBMPlexSansArabic_400Regular.ttf'],
        ['500Medium', 'IBMPlexSansArabic_500Medium.ttf'],
        ['600SemiBold', 'IBMPlexSansArabic_600SemiBold.ttf'],
        ['700Bold', 'IBMPlexSansArabic_700Bold.ttf'],
      ];
      for (const [subDir, ttfName] of fontEntries) {
        const srcTtf = path.join(fontPkgDir, subDir, ttfName);
        if (fs.existsSync(srcTtf)) {
          fs.copyFileSync(srcTtf, path.join(assetsFontsDir, ttfName));
        }
      }

      return mod;
    },
  ]);

  return config;
}

module.exports = withNativeMqttTcp;
