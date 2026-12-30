import { useEffect, useRef, useState } from 'react'
import type { Translator } from './i18n'
import { requestCamera, stopCamera } from './lib/camera'

export function PhotoPicker({ t, onChange, selfie = false, disabled = false }: { t: Translator; onChange: (file: File | null) => void; selfie?: boolean; disabled?: boolean }) {
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraReady, setCameraReady] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [capturing, setCapturing] = useState(false)
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (disabled) setCameraOpen(false) }, [disabled])

  useEffect(() => {
    if (!photo) { setPreview(''); return }
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  useEffect(() => {
    if (!cameraOpen) return
    let active = true
    let stream: MediaStream | null = null
    setCameraReady(false)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(t('cameraUnavailable'))
      setCameraOpen(false)
      return
    }
    requestCamera(navigator.mediaDevices, () => active, selfie ? 'user' : 'environment').then(async result => {
      if (!result) return
      if (!active) { stopCamera(result); return }
      stream = result
      const video = videoRef.current
      if (!video) { stopCamera(result); stream = null; return }
      video.srcObject = result
      await video.play()
    }).catch(() => {
      if (stream) { stopCamera(stream); stream = null }
      if (active) { setCameraError(t('cameraUnavailable')); setCameraOpen(false) }
    })
    return () => {
      active = false
      if (stream) stopCamera(stream)
      if (videoRef.current) videoRef.current.srcObject = null
    }
  }, [cameraOpen, t, selfie])

  function choose(file: File) {
    setPhoto(file)
    onChange(file)
  }

  function capture() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) { setCameraError(t('captureError')); return }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) { setCameraError(t('captureError')); return }
    context.drawImage(video, 0, 0)
    setCapturing(true)
    canvas.toBlob(blob => {
      setCapturing(false)
      if (!blob) { setCameraError(t('captureError')); return }
      const file = new File([blob], 'aleva-photo.jpg', { type: 'image/jpeg' })
      if (fileRef.current) fileRef.current.value = ''
      choose(file)
      setCameraOpen(false)
      setCameraError('')
    }, 'image/jpeg', 0.9)
  }

  return <div className="full photo-picker">
    <label>{t(selfie ? 'selfiePhoto' : 'photo')}<input ref={fileRef} type="file" disabled={disabled} accept="image/jpeg,image/png,image/webp" onChange={event => {
      const file = event.target.files?.[0]
      if (file) { setCameraOpen(false); setCameraError(''); choose(file) }
    }} /><small>{t(selfie ? 'selfiePhotoHelp' : 'photoHelp')}</small></label>
    {!cameraOpen && <button className="secondary" type="button" disabled={capturing || disabled} onClick={() => { setCameraError(''); setCameraOpen(true) }}>{t('openCamera')}</button>}
    {cameraOpen && <div className="camera">
      <video ref={videoRef} autoPlay muted playsInline onPlaying={() => setCameraReady(true)} aria-label={t('cameraPreview')} />
      <div className="actions"><button className="primary" type="button" disabled={!cameraReady || capturing} onClick={capture}>{t('takePhoto')}</button><button className="secondary" type="button" disabled={capturing} onClick={() => setCameraOpen(false)}>{t('closeCamera')}</button></div>
    </div>}
    {cameraError && <p className="error" role="alert">{cameraError}</p>}
    {preview && <div className="selected-photo"><img src={preview} alt={t('selectedPhoto')} /><span>{t('selectedPhoto')}</span></div>}
  </div>
}
