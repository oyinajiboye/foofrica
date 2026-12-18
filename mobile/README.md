# Footfrica Mobile (iOS & Android)

Native iOS and Android mobile application for Footfrica, built with **Expo SDK 52**, **React Native**, **TypeScript**, and **Expo Router**.

## Setup & Local Development

1. Start the Footfrica Fastify backend:
   ```bash
   cd ../app/server
   npm run dev
   ```
2. Start the Expo dev server:
   ```bash
   cd mobile
   EXPO_PUBLIC_API_URL=http://localhost:3001 npx expo start
   ```
   - Press `i` to open in the iOS Simulator (macOS + Xcode)
   - Press `a` to open in the Android Emulator
   - Or scan the QR code with Expo Go / development build

## Building for iOS & Android (EAS Build)

Configured in `eas.json` with `development`, `preview` (Android APK + internal iOS), and `production` (App Store + Google Play AAB) profiles:

```bash
npx eas build --platform all --profile preview
npx eas build --platform all --profile production
```

## Verification

- `npm run typecheck` (`tsc --noEmit`)
- `npx expo config --type public`
- `npx expo export --platform ios --platform android`
