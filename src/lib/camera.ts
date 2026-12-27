type CameraStream = { getTracks(): { stop(): void }[] }

export function stopCamera(stream: CameraStream) {
  stream.getTracks().forEach(track => track.stop())
}

export async function requestCamera<T extends CameraStream>(devices: { getUserMedia(constraints: MediaStreamConstraints): Promise<T> }, isActive: () => boolean) {
  const stream = await devices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
  if (!isActive()) {
    stopCamera(stream)
    return null
  }
  return stream
}
