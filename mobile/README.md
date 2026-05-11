# DSphere Mobile (iOS + Android)

## Quick Start

1. Install deps
   - `cd mobile`
   - `npm install`
2. Set API base URL in `app.json` -> `expo.extra.apiBaseUrl`
3. Run iOS
   - `npm run ios`
4. Run Android
   - `npm run android`

## Implemented Modules

- User signin (`/api/auth/mobile/login`, `/api/auth/mobile/select-tenant`)
- Session refresh/logout (`/api/auth/mobile/refresh`, `/api/auth/mobile/logout`)
- AI assistant request (`/api/ai/chat`)
- Customer list request (`/api/customers`)
- Ticket list request (`/api/tickets/v2`)
- **Approval Center** (`/api/approval-center/*`)
  - View pending approvals
  - View my applications
  - View approval history
  - Approve/Reject/Return/Comment actions
  - Withdraw applications

## Push Notifications Setup

### Prerequisites

1. Install EAS CLI: `npm install -g eas-cli`
2. Login to Expo: `eas login`
3. Configure project: `eas build:configure`

### iOS (APNs)

1. **Apple Developer Account**: Ensure you have an Apple Developer account with push notification capabilities enabled for your App ID.

2. **Configure APNs Key** (recommended):
   - Go to [Apple Developer Portal](https://developer.apple.com/account/resources/authkeys/list)
   - Create a new key with APNs capability
   - Download the .p8 key file
   - Note the Key ID and Team ID

3. **Upload to EAS**:
   ```bash
   eas credentials
   # Select iOS > production > Push Notifications
   # Upload your .p8 key file
   ```

4. **Build for iOS**:
   ```bash
   eas build --platform ios
   ```

5. **Test on physical device** (push notifications don't work on simulator)

### Android (FCM)

1. **Firebase Console**:
   - Go to [Firebase Console](https://console.firebase.google.com/)
   - Create a new project or use existing one
   - Add Android app with package name `com.dsphere.internal.mobile`
   - Download `google-services.json`

2. **Add credentials**:
   - Place `google-services.json` in `mobile/` directory
   - The app.json already references it

3. **Upload Server Key to EAS** (optional, for Expo Push):
   ```bash
   eas credentials
   # Select Android > production > Push Notifications
   # Upload FCM Server Key
   ```

4. **Build for Android**:
   ```bash
   eas build --platform android
   ```

### Testing Push Notifications

1. **Run the migration** to create the `device_push_tokens` table:
   ```bash
   cd server
   npm run migrate
   ```

2. **Login to the mobile app** on a physical device

3. **Submit an approval request** from the web app

4. **Check that the approver receives a push notification**

### Troubleshooting

- **iOS Simulator**: Push notifications only work on physical devices
- **Token not registering**: Check that `expo.extra.eas.projectId` is set in app.json
- **Notifications not received**: Verify APNs/FCM credentials are correctly configured in EAS

## Notes

- Access token auto-refreshes on `401`.
- Tokens are stored in `expo-secure-store`.
- Push tokens are registered automatically on login and unregistered on logout.
- Tapping an approval notification opens the Approvals tab.
