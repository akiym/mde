import { StateEffect, StateField } from '@codemirror/state'

export const setCurrentFilePathEffect = StateEffect.define<string | null>()

export const currentFilePathField = StateField.define<string | null>({
  create() {
    return null
  },
  update(filePath, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setCurrentFilePathEffect)) {
        return effect.value
      }
    }
    return filePath
  },
})

let imageOverlay: HTMLDivElement | null = null

const handleOverlayKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    hideImageOverlay()
  }
}

export const hideImageOverlay = () => {
  if (imageOverlay) {
    imageOverlay.remove()
    imageOverlay = null
    document.removeEventListener('keydown', handleOverlayKeydown)
  }
}

export const showImageOverlay = (url: string, dark: boolean) => {
  if (imageOverlay) return

  imageOverlay = document.createElement('div')
  imageOverlay.className = 'cm-image-overlay'
  if (dark) imageOverlay.classList.add('cm-dark')
  const img = document.createElement('img')
  img.src = url
  imageOverlay.appendChild(img)

  imageOverlay.addEventListener('click', hideImageOverlay)
  document.addEventListener('keydown', handleOverlayKeydown)
  document.body.appendChild(imageOverlay)
}

let imagePreview: HTMLDivElement | null = null

export const showImagePreview = (url: string, alt: string, anchor: HTMLElement, dark: boolean) => {
  hideImagePreview()

  imagePreview = document.createElement('div')
  imagePreview.className = 'cm-markdown-image-preview'
  if (dark) imagePreview.classList.add('cm-dark')
  const img = document.createElement('img')
  img.src = url
  img.alt = alt
  imagePreview.appendChild(img)

  const rect = anchor.getBoundingClientRect()
  imagePreview.style.position = 'fixed'
  imagePreview.style.left = `${rect.left}px`
  imagePreview.style.top = `${rect.bottom + 4}px`

  document.body.appendChild(imagePreview)
}

export const hideImagePreview = () => {
  if (imagePreview) {
    imagePreview.remove()
    imagePreview = null
  }
}
