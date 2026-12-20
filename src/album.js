// Photos stay local to this origin. Keep a session copy if storage is disabled.
function archive() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('starry-tide', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('prints', {keyPath:'id'})
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function voyageAlbum(onCover, notify) {
  const $ = id => document.getElementById(id)
  const modal = $('album'), strip = $('prints')
  const db = archive().catch(() => null)
  const photos = []
  let selected = 0, busy = false
  function choose(index) {
    selected = index
    const photo = photos[index]
    $('photoView').hidden = !photo
    $('emptyAlbum').hidden = !!photo
    if (!photo) return
    $('print').src = photo.url
    $('print').alt = photo.caption
    $('caption').textContent = photo.caption
    $('download').href = photo.url
    $('download').download = '海的星夜-' + photo.id + '.jpg'
    $('photoIndex').textContent = (index+1) + ' / ' + photos.length
    for (const [i,button] of [...strip.children].entries()) {
      button.setAttribute('aria-current', String(i === index))
    }
    strip.children[index].scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function insert(record) {
    const photo = {...record, url: URL.createObjectURL(record.blob)}
    photos.unshift(photo)
    const button = document.createElement('button')
    const image = new Image()
    image.alt = photo.caption
    image.loading = 'lazy'
    image.src = photo.url
    button.append(image)
    button.onclick = () => choose(photos.indexOf(photo))
    strip.prepend(button)
  }
  const ready = db.then(store => {
    if (!store) return
    return new Promise(resolve => {
      const read = store.transaction('prints').objectStore('prints').getAll()
      read.onerror = resolve
      read.onsuccess = () => {
        read.result.forEach(insert)
        onCover(photos[0]?.url)
        resolve()
      }
    })
  }).catch(() => {})
  $('closeAlbum').onclick = () => modal.close()
  modal.onkeydown = event => {
    const delta = {ArrowLeft:-1, ArrowRight:1}[event.key]
    if (!delta || !photos.length) return
    event.preventDefault()
    choose((selected + delta + photos.length) % photos.length)
  }
  return {
    get open() { return modal.open },
    async show() {
      await ready
      if (!modal.open) modal.showModal()
      choose(0)
    },
    capture(canvas, label) {
      if (busy) return
      busy = true
      const id = Date.now()
      const caption = label + '  ·  ' + new Date(id).toLocaleString('zh-CN', {hour12:false})
      // Called immediately after render, before WebGL discards the frame.
      canvas.toBlob(async blob => {
        try {
          if (!blob) return notify('未能生成照片，请再试一次')
          await ready
          const record = {id, caption, blob}
          insert(record)
          onCover(photos[0].url)
          if (modal.open) choose(0)
          const store = await db
          if (!store) throw Error('Session only')
          await new Promise((resolve,reject) => {
            const tx = store.transaction('prints','readwrite')
            tx.oncomplete = resolve
            tx.onabort = reject
            tx.objectStore('prints').put(record)
          })
          notify('已收入航海相册')
        } catch {
          notify('照片仅在本次航行保留，请到相册下载')
        } finally {
          busy = false
        }
      }, 'image/jpeg', .95)
    }
  }
}

