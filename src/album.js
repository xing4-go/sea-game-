// Photos stay local to this origin. Keep a session copy if storage is disabled.
function archive(idb = globalThis.indexedDB) {
  if (!idb) return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    const request = idb.open('starry-tide', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('prints', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function voyageAlbum(onCover, notify, env = {}) {
  const doc = env.doc ?? document
  const idb = env.idb !== undefined ? env.idb : globalThis.indexedDB
  const urlApi = env.urlApi ?? URL
  const ImageCtor = env.Image ?? globalThis.Image
  const $ = id => doc.getElementById(id)
  const modal = $('album'), strip = $('prints')
  const prevBtn = $('prevPhoto'), nextBtn = $('nextPhoto'), deleteBtn = $('deletePhoto')
  const db = archive(idb).catch(() => null)
  const photos = []
  let selected = 0, busy = false

  function choose(index) {
    if (!photos.length) {
      selected = 0
      $('photoView').hidden = true
      $('emptyAlbum').hidden = false
      $('print').removeAttribute?.('src')
      if (prevBtn) prevBtn.disabled = true
      if (nextBtn) nextBtn.disabled = true
      return
    }
    const clamped = Math.max(0, Math.min(index, photos.length - 1))
    selected = clamped
    const photo = photos[clamped]
    $('photoView').hidden = false
    $('emptyAlbum').hidden = true
    $('print').src = photo.url
    $('print').alt = photo.caption
    $('caption').textContent = photo.caption
    $('download').href = photo.url
    $('download').download = '星夜之海-' + photo.id + '.jpg'
    $('photoIndex').textContent = (clamped + 1) + ' / ' + photos.length
    if (prevBtn) prevBtn.disabled = photos.length <= 1
    if (nextBtn) nextBtn.disabled = photos.length <= 1
    for (const [i, button] of [...strip.children].entries()) {
      button.setAttribute('aria-current', String(i === clamped))
    }
    strip.children[clamped]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  function step(delta) {
    if (photos.length <= 1) return
    choose((selected + delta + photos.length) % photos.length)
  }

  function insert(record) {
    const photo = { ...record, url: urlApi.createObjectURL(record.blob) }
    photos.unshift(photo)
    const button = doc.createElement('button')
    const image = ImageCtor ? new ImageCtor() : doc.createElement('img')
    image.alt = photo.caption
    image.loading = 'lazy'
    image.src = photo.url
    button.append(image)
    button.onclick = () => choose(photos.indexOf(photo))
    strip.prepend(button)
  }

  async function removeSelected() {
    if (!photos.length) return false
    const index = selected
    const [removed] = photos.splice(index, 1)
    strip.children[index]?.remove()
    if (removed.url) urlApi.revokeObjectURL?.(removed.url)
    onCover?.(photos[0]?.url ?? null)
    choose(Math.min(index, Math.max(0, photos.length - 1)))
    try {
      const store = await db
      if (store) {
        await new Promise(resolve => {
          const tx = store.transaction('prints', 'readwrite')
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve()
          tx.objectStore('prints').delete(removed.id)
        })
      }
    } catch { /* Ignore storage deletion error and keep session list synced. */ }
    notify?.('已从航海相册删除')
    return true
  }

  const ready = db.then(store => {
    if (!store) return
    return new Promise(resolve => {
      const read = store.transaction('prints').objectStore('prints').getAll()
      read.onerror = resolve
      read.onsuccess = () => {
        read.result.forEach(insert)
        onCover?.(photos[0]?.url ?? null)
        resolve()
      }
    })
  }).catch(() => {})

  $('closeAlbum').onclick = () => modal.close()
  if (prevBtn) prevBtn.onclick = () => step(-1)
  if (nextBtn) nextBtn.onclick = () => step(1)
  if (deleteBtn) deleteBtn.onclick = () => removeSelected()
  modal.onkeydown = event => {
    const delta = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (delta) {
      if (!photos.length) return
      event.preventDefault()
      step(delta)
      return
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && photos.length) {
      event.preventDefault()
      removeSelected()
    }
  }

  return {
    get open() { return modal.open },
    get count() { return photos.length },
    get selected() { return selected },
    ready,
    step,
    removeSelected,
    async show() {
      await ready
      if (!modal.open) modal.showModal()
      choose(0)
    },
    capture(canvas, label) {
      if (busy) return
      busy = true
      const id = Date.now()
      const caption = label + '  ·  ' + new Date(id).toLocaleString('zh-CN', { hour12: false })
      // Called immediately after render, before WebGL discards the frame.
      canvas.toBlob(async blob => {
        try {
          if (!blob) return notify?.('未能生成照片，请再试一次')
          await ready
          const record = { id, caption, blob }
          insert(record)
          onCover?.(photos[0].url)
          if (modal.open) choose(0)
          const store = await db
          if (!store) throw Error('Session only')
          await new Promise((resolve, reject) => {
            const tx = store.transaction('prints', 'readwrite')
            tx.oncomplete = resolve
            tx.onabort = reject
            tx.objectStore('prints').put(record)
          })
          notify?.('已收入航海相册')
        } catch {
          notify?.('照片仅在本次航行保留，请到相册下载')
        } finally {
          busy = false
        }
      }, 'image/jpeg', .95)
    }
  }
}
