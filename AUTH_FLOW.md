# Authentication & Garmin Integration Flow

## Overview

The RunCompare app now includes a complete onboarding and authentication flow that guides users from first visit through Garmin account connection.

## Flow Screens

### 1. Welcome Screen (`/welcome`)
- App introduction with logo and value proposition
- Feature highlights
- "Continue with Email" CTA
- Entry point for new users

### 2. Login Screen (`/login`)
- Email input for authentication
- Magic link concept (simulated)
- Simple, friction-free login

### 3. Connect Garmin (`/connect-garmin`)
- Explanation of why Garmin connection is needed
- List of data accessed (workouts, heart rate, metrics)
- Trust indicators and privacy messaging
- "Connect to Garmin" primary action
- "Skip for now" option

### 4. Loading Screen (`/garmin-loading`)
- OAuth redirect simulation
- Animated progress indicators
- Security badge
- Smooth transition experience

### 5. Success Screen (`/garmin-success`)
- Confirmation message
- Feature unlocks preview
- "Start analyzing workouts" CTA
- Stores auth state and navigates to dashboard

### 6. Error Screen (`/garmin-error`)
- Error messaging
- Common troubleshooting tips
- "Try again" action
- "Go to dashboard" fallback
- Support contact option

## Authentication State

The app uses simple localStorage-based authentication:

```javascript
// Check if authenticated
localStorage.getItem('garmin_connected') === 'true'

// Set authenticated
localStorage.setItem('garmin_connected', 'true')

// Clear authentication
localStorage.removeItem('garmin_connected')
```

## Route Protection

Protected routes automatically redirect unauthenticated users to `/welcome`:

- `/` - Dashboard (protected)
- `/compare` - Workout Comparison (protected)
- `/weekly` - Weekly Analysis (protected)
- `/workout/:id` - Workout Details (protected)

## Dev Tools

Access development tools at `/dev` to:
- View current auth status
- Set/clear authentication state
- Quick navigate between screens
- Test the complete flow

**Access**: Hover over bottom-right corner of Welcome screen to reveal Dev Tools link.

## Settings & Logout

Users can disconnect their Garmin account via the Settings dialog:
- Click the settings icon in the Dashboard header
- View account info and privacy details
- Click "Disconnect Garmin" to log out
- Redirects to Welcome screen

## Testing the Flow

1. Start at `/welcome` (or any protected route will redirect here)
2. Click "Continue with Email"
3. Enter any email and click "Continue"
4. Click "Connect to Garmin" on the connection screen
5. Wait for loading animation (simulated OAuth)
6. See success or error (80% success rate by default)
7. On success, navigate to dashboard

To reset and test again:
- Use `/dev` to clear auth state
- Or use Settings > Disconnect Garmin

## Customization

To modify the flow:

- **Success Rate**: Edit `ConnectGarmin.tsx` line with `Math.random() > 0.2`
- **Loading Duration**: Edit `ConnectGarmin.tsx` setTimeout value
- **Storage Key**: Search for `'garmin_connected'` to update
- **Auth Check**: Modify `isAuthenticated()` in `routes.tsx`
