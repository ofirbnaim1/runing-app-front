import { registerSW } from 'virtual:pwa-register'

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

  const updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh() {
      markUpdatePending()

      if (document.visibilityState === 'hidden') {
        void applyPendingUpdate()
      }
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

  const applyPendingUpdate = async () => {
    if (reloading || !hasPendingUpdate()) {
      return
    }

    reloading = true
    clearPendingUpdate()

    await updateServiceWorker(true)
  }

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
