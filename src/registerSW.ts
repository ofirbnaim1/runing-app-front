import { registerSW } from 'virtual:pwa-register'
import { reloadWhenUnseen } from './app/components/brand/bootSplash.ts'

const UPDATE_PENDING_KEY = 'runcompare-pwa-update-pending'

const markUpdatePending = () => {
  window.localStorage.setItem(UPDATE_PENDING_KEY, 'true')
}

const clearPendingUpdate = () => {
  window.localStorage.removeItem(UPDATE_PENDING_KEY)
}

const hasPendingUpdate = () => window.localStorage.getItem(UPDATE_PENDING_KEY) === 'true'

export function registerAppServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    return
  }

  let reloading = false

  const applyPendingUpdate = async () => {
    if (reloading || !hasPendingUpdate()) {
      return
    }

    reloading = true
    clearPendingUpdate()

    await updateServiceWorker(true)
  }

  const updateServiceWorker = registerSW({
    immediate: true,
    // A new version took over: without this the plugin reloads at once, and the boot splash showed twice.
    // The reload waits until the app is in the background.
    onNeedReload() {
      reloadWhenUnseen()
    },
    onNeedRefresh() {
      markUpdatePending()
      void applyPendingUpdate()
    },
    onOfflineReady() {
      clearPendingUpdate()
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) {
        return
      }

      void registration.update()

      window.setInterval(() => {
        void registration.update()
      }, 60 * 1000)
    },
  })

  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && hasPendingUpdate()) {
      void applyPendingUpdate()
    }
  })

  window.addEventListener('pageshow', () => {
    if (hasPendingUpdate()) {
      void applyPendingUpdate()
    }
  })
}
