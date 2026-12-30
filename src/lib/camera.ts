type CameraStream = { getTracks(): { stop(): void }[] }

export function stopCamera(stream: CameraStream) {
  stream.getTracks().forEach(track => track.stop())
}

export async function requestCamera<T extends CameraStream>(devices: { getUserMedia(constraints: MediaStreamConstraints): Promise<T> }, isActive: () => boolean, facing: 'user' | 'environment' = 'environment') {
  const stream = await devices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false })
  if (!isActive()) {
    stopCamera(stream)
    return null
  }
  return stream
}
