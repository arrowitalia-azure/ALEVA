import { describe, expect, it, vi } from 'vitest'
import { requestCamera, stopCamera } from './camera'

describe('camera lifecycle', () => {
  it('stops all tracks if the camera opens after the form was closed', async () => {
    const stop = vi.fn()
    const stream = { getTracks: () => [{ stop }] }
    const devices = { getUserMedia: vi.fn().mockResolvedValue(stream) }
    expect(await requestCamera(devices, () => false)).toBeNull()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('uses the rear camera when available and stops it on close', async () => {
    const stop = vi.fn()
    const stream = { getTracks: () => [{ stop }] }
    const devices = { getUserMedia: vi.fn().mockResolvedValue(stream) }
    expect(await requestCamera(devices, () => true)).toBe(stream)
    expect(devices.getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'environment' } }, audio: false })
    stopCamera(stream)
    expect(stop).toHaveBeenCalledOnce()
  })

  it('propagates camera permission errors', async () => {
    const devices = { getUserMedia: vi.fn().mockRejectedValue(new Error('denied')) }
    await expect(requestCamera(devices, () => true)).rejects.toThrow('denied')
  })

  it('requests the front camera for a selfie', async () => {
    const devices = { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [] }) }
    await requestCamera(devices, () => true, 'user')
    expect(devices.getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'user' } }, audio: false })
  })
})
