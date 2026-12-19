import React from 'react'
import ReactDOM from 'react-dom/client'

import { initPlatform, platform } from './platform'
import { rootFor } from './root'

initPlatform()
  .then(() => {
    const Root = rootFor(platform.window.name)
    ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
      <React.StrictMode>
        <Root />
      </React.StrictMode>,
    )
  })
  .catch((error) => {
    console.error('Failed to initialise the platform layer:', error)
  })
